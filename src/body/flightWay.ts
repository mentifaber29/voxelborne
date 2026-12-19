// Round 20a, the death of z20e-s6 (2026-12-04, main 58b554ce, server 6, 103.7 min, "slain by Zombie" at (-13905, -35, 9975),
// docs/phases/20a.md): full iron, a shield, an iron sword, 30 meals, 86 cobblestone and 46 cobbled deepslate. Deep in a cave at
// y -38 the group's flight from a zombie dungeon's six zombies ran 40 blocks south into a side passage, the zombies and a skeleton
// after it. The passage goes on south-east up a crawl to a dead end; the way back is the cave they came out of. At health 11 the
// low-health flight came four times in 2.2 s: "went 0 blocks back the way it came; still 7 hostiles within 14 blocks, nearest
// zombie 1.8 blocks away; a hostile came close again", each over within 60 ms, two blows with the shield down between them; then
// the fight where it stood ("no pillar and no walls there"), then the group's flight to the crawl's dead end and back through the
// zombies, seven blows in 7 s with the shield down, dead.
//
// The cause (the real place, the server test flightWay20a.itest.ts, line 4 of 4 flights "0 blocks"): the flight's retreat along
// the trail (reflexes.ts retreat) found no trail point farther from the zombies (wayBack: all back toward them), so it took its
// one short leg straight away from them by direction: (-13910, 9975), rock at the passage's bend, "no path" at once. The retreat
// ended at 0 blocks with no stall (no leg stood: none was walked), and fleeWith returned its words there: the open flight to a
// refuge among the cells the bot can walk to (fleeToRefuge, which finds the crawl) runs only after a stall. "No pillar and no
// walls there" are the words of 8y's fight where it stands (stuckFight.ts), written for outOfReachAfterStalls (the pillar and the
// walls tried first); the 9m chain that started it here (hurtStanding.ts afterCut: the flight after a cut got nowhere) tries
// neither. The walls would have closed there (7 blocks to place, none held) and a nook was a step off (19c's caveNookPlan).
//
// The owner's word (2026-12-04): "there is no such thing as not getting away, you can always run somewhere or wall yourself
// in"; "always back when fleeing is too narrow an option, as I said, just flee somewhere else or wall in". So:
// - `onward`: a retreat that got nowhere (under BACK_NO_GAIN) is not the flight's end: the open flight next, as after a stall
//   (another free way, through or past them where that is the way: 5r's rule).
// - `dig`: in the overworld below ground (a cave: gatherFood.ts undergroundAt, not a tree's log over a pit), a flight that got
//   nowhere (under FLIGHT_NO_GAIN from where it began) or that was hit on the way (19c's count: CAVE_DIG_HITS hurts within
//   CAVE_DIG_HITS_MS), a mob that strikes still near (DIG_NEAR): into the wall at once (19c's dig-in, reflexes.ts digIntoWall: a
//   nook a few steps off dug with the quickest pickaxe, the mobs at its mouth fought there one at a time by the shield rule,
//   walled behind, the hold until healed; no nook: the walls where it stands where they close), now in full gear too. In the
//   low-health flight after it and on its open legs (the leg cut when the blows come on the way); in the group's flight so too; in
//   the 9m chain (hurtStanding.ts afterCut: the flight after the cut got nowhere) before its fight where it stands, which says "no
//   nook and no walls there" only where neither went (its words "no pillar and no walls there" were 8y's, of
//   outOfReachAfterStalls; this chain tried neither: "no pillar or walls tried").
// - `deadEnd`: where no free way is left, the walls (13u's dead end, deadEnd.ts, read for wither skeletons on a bridge): the
//   mobs that strike only at hand in a cave (a zombie's kind) follow a flight as wither skeletons do, so the read is made on
//   them too (deadEndKind), in the group's flight (13u's) and in the low-health flight's open legs (reflexes.ts fleeToRefuge):
//   the cells the bot reaches before them closed all round, the one way on back through them, the flight to its far end where
//   the walls close and the walls there, the hold in them till healed. On the place: the side passage and its crawl, the
//   zombies at its mouth.
// Each knob off: the line (FLIGHT20A_ONWARD=off, FLIGHT20A_DIG=off, FLIGHT20A_DEADEND=off).
//
// Round 20a2 (docs/phases/20a2.md), 20a's open point 1: 13u's dead end read was skipped while a shooter saw the bot at the pick
// (13u's caution: walls in a shooter's sight a target; never measured). On z20e-s6's place 20a's fix walled in only because the
// skeleton behind the zombies lost its sight before the second pick (4.1 s). The owner's word (2026-12-04): why should a
// skeleton that sees the bot keep it from walling in, when the walls are what keeps its arrows off; drop that condition. So
// (`deadEndSeenKnobs`):
// - `seen`: a walking shooter (caution.ts WALKING_SHOOTERS: a skeleton's kind, a pillager) in sight no longer keeps the read off,
//   and the walking shooters are none of the group the read splits on (they follow no flight into a dead end's mouth to
//   strike; 14o's deadEndGroup took out only those out of sight). A shooter that does not walk (a blaze, a ghast) in sight keeps
//   it off as before. With one in sight at the read the far end is the walls' (5l: no pillar while a shooter sees the bot;
//   pillarUp.ts pillarPlanOf refuses it there), with the roof (18k: every break-off's walls) and the sides toward the shooters
//   first (5l's and 8n's order in reflexes.ts bunker, as it was).
// - `shield`: on the leg to the dead end's far end the shield toward a shot that comes (a bow drawn at the bot, an arrow on its
//   way: shield.ts shotComing), the leg held for it (a raised shield slows the walk to a fifth and faces the way it looks: a
//   player stops, turns and blocks), while no mob that strikes is within DEAD_END_SHIELD_CLEAR and the stops in the flight are
//   under DEAD_END_SHIELD_MS; then on to the far end. 5x's stops for the flight's legs (reflexes.ts flightKnobs.shieldStops)
//   stay off.
// Each off: the line (FLIGHT20A2_SEEN=off, FLIGHT20A2_SHIELD=off).
//
// Round 10m4 (docs/phases/10m4.md; the owner's word of 2026-12-05, his answers 169 and 190): 10m2's 4.2, 9u's start with
// the group about the bot (three zombies at hand, a skeleton in sight). Read below ground (20a's plain kinds), the group's split
// left the bot its own cell, or the two beside it, closed all round: "a dead end of 1 cells behind the bot, the 3 between it and
// the way on", its far end where the bot stood, 0.4 from them. The far end's walls were planned by the terrain alone (no mob in
// them), so they "closed"; with the zombies in three of their cells they could not ("2 held, cannot close"), and the walls went
// on 16 to 19 s under their blows (health 17 to 7). The same read in z19c-s3's side passage (caveShooters20a3.itest.ts `crowd`,
// three zombies at hand, the skeletons across the water): "a dead end of 3 cells", its far end a step off and 2 from them, its
// walls "7 to place, 0 held, can close" at the plan, then the zombies at them: 12 blows, dead (the line's probe). The split's
// region there is closed by the mobs round the bot, not by the terrain (14j's mouths are one place: they stand within two of each
// other). The owner: run through the mobs first; the way on is through them. So (`deadEndHeldKnobs.held`): a plain dead end (20a's
// read on a zombie's kind) whose far end is within DEAD_END_HELD_CLEAR of the group and whose walls there have more than
// HELD_SIDES_MAX sides to fill (the terrain's plan) is none: the walls would go up among them, more than one side for them to
// hold. The flight's pick as before (through or past them, 5r). A far end in a crawl or on a stair (one side to fill), one
// farther off, and 13u's wither skeletons' dead ends as they were. FLIGHT10M4_HELD=off: the line.
//
// Round 7j2 (docs/phases/7j2.md; the owner's word of 2026-12-05: a server test failing on main that no round explains
// is a regression): zombieCrowd7z.itest.ts `room` (z1y-s4's room: four zombies at hand west, north and south of the bot, a
// skeleton 8 off in the room, the tunnel the bot came by east of it, its stair up to a hall). It passed 4 of 4 on 20a2's first
// parent (1410b753: the skeleton in sight kept the read off at the first pick, the flight ran up the stair and walled in at
// the hall's far end, "a dead end of 195 cells ..., 21.2 from them") and failed from 20a2's merge (4afd5e3b: 2 of 4 dead; main
// 01b60278: 1 and 2 of 4 dead, the others 9 and 13 s held in walls among them). With the skeleton in sight no longer a bar
// (20a2's `seen`) the first pick reads the group's split: the zombie south-east of the bot is as near the tunnel as the bot
// in a straight line, so "a dead end of 6 cells behind the bot, the 4 between it and the way on, a skeleton in sight, at its
// far end (7645, 150, 7919), 3.3 from them": the tunnel's mouth, three sides to fill and the roof, the terrain's way on (the
// stair, the hall) past it. The walls there went up among them (2 and 3 of 4 sides, blows, dead) or closed with the zombies
// at them (held 9 to 33 s in the mouth). 10m4's rule is this one (walls among them; the way on is through them), its reach
// set by a far end at the bot's feet. So (`deadEndHeldSeenKnobs.seen`): with a walking shooter in sight at the read (20a2's
// read, its walls with the roof and the shooter's side first) a plain far end within DEAD_END_HELD_SEEN_CLEAR of the group,
// more than HELD_SIDES_MAX sides to fill, is none as well. 20a2's own read (z20e-s6's crawl, 17.3 off, one side) and the
// others logged with a skeleton in sight (12.6 off) as they were; a read with no shooter in sight keeps 10m4's 2.5.
// FLIGHT7J2_SEEN=off: the line.
import { WALKING_SHOOTERS } from "./caution";
import { DEAD_END_KINDS } from "./deadEnd";
import { HELD_SIDES_MAX } from "./walls";

/** 20a's switches (the server test's arms): all on by default. */
export const flightWayKnobs = {
  onward: (process.env.FLIGHT20A_ONWARD ?? "on").trim().toLowerCase() !== "off",
  dig: (process.env.FLIGHT20A_DIG ?? "on").trim().toLowerCase() !== "off",
  deadEnd: (process.env.FLIGHT20A_DEADEND ?? "on").trim().toLowerCase() !== "off"
};

/** 20a: a retreat that got the bot less far than this got nowhere (reflexes.ts LEG_NO_GAIN's measure). */
export const BACK_NO_GAIN = 1.5;
/** 20a: a flight that got the bot less far than this from where it began got nowhere (caveFlight.ts HELD_WITHIN's measure). */
export const FLIGHT_NO_GAIN = 2;
/** 20a: a mob that strikes this near at the flight's end (recover's "a hostile came close again") is still on the bot. */
export const DIG_NEAR = 5;

/** 20a (pure): after the retreat along the trail, the open flight too: the knob on, no stall (that one goes on already), and it got nowhere. */
export function onwardAfterBack(moved: number, stalls: number): boolean {
  return flightWayKnobs.onward && stalls === 0 && moved < BACK_NO_GAIN;
}

/**
 * 20a (pure): whether the flight digs into the wall (or walls in) now: the knob on, in the overworld below ground, a mob that
 * strikes within DIG_NEAR, and the flight got nowhere (`moved` under FLIGHT_NO_GAIN) or the bot was hurt `least` times or more
 * lately (`hits`: 19c's count, CAVE_DIG_HITS).
 */
export function flightDigWanted(r: { overworld: boolean; below: boolean; strikerNear: boolean; moved: number; hits: number; least: number }): boolean {
  if (!flightWayKnobs.dig || !r.overworld || !r.below || !r.strikerNear) return false;
  return r.moved < FLIGHT_NO_GAIN || r.hits >= r.least;
}

/**
 * 20a (pure): whether 13u's dead end is read for a mob of `name` (deadEnd.ts): DEAD_END_KINDS as ever; with `deadEnd` on, in
 * the overworld below ground, one that strikes only at hand (`plain`: reflexes.ts plainStriker, a zombie's kind) too.
 */
export function deadEndKind(name: string, r: { overworld: boolean; below: boolean; plain: boolean }): boolean {
  return DEAD_END_KINDS.has(name) || (flightWayKnobs.deadEnd && r.overworld && r.below && r.plain);
}

/** 20a2's switches (the server test's arms, flightWay20a2.itest.ts): all on by default. */
export const deadEndSeenKnobs = {
  seen: (process.env.FLIGHT20A2_SEEN ?? "on").trim().toLowerCase() !== "off",
  shield: (process.env.FLIGHT20A2_SHIELD ?? "on").trim().toLowerCase() !== "off"
};

/** 20a2: the leg to the dead end's far end stops for the shield only while no mob that strikes is this near (a stop's 1.5 s at a zombie's pace). */
export const DEAD_END_SHIELD_CLEAR = 6;
/** 20a2: the leg's stops for the shield, at most this long in a flight (5x's FLIGHT_SHIELD_MS). */
export const DEAD_END_SHIELD_MS = 4000;
/** 20a2: one stop for the shield at most this long (the draw's second and the arrow's flight). */
export const DEAD_END_SHIELD_STOP_MS = 1500;

/**
 * 20a2 (pure): whether a shooter of `name` that sees the bot keeps 13u's dead end read off: every one with `seen` off (13u's
 * rule); with it on, one that does not walk (a blaze, a ghast), not a walking one (a skeleton's kind: the walls keep its arrows off).
 */
export function shooterBarsDeadEnd(name: string): boolean {
  return !deadEndSeenKnobs.seen || !WALKING_SHOOTERS.has(name);
}

/** 20a2 (pure): the group 13u's dead end is split on: with `seen` on, without the walking shooters (seen or not); off, the whole group. */
export function deadEndStrikers<T extends { name: string }>(group: readonly T[]): T[] {
  return deadEndSeenKnobs.seen ? group.filter((e) => !WALKING_SHOOTERS.has(e.name)) : [...group];
}

/**
 * 20a2 (pure): whether the leg to the dead end's far end stops for the shield now: `shield` on, the leg to the far end
 * (`toEnd`), a shot coming (`shot`), no mob that strikes within DEAD_END_SHIELD_CLEAR (`striker`: the nearest one's distance)
 * and the flight's stops so far (`usedMs`) under DEAD_END_SHIELD_MS.
 */
export function deadEndShieldStop(r: { toEnd: boolean; shot: boolean; striker: number; usedMs: number }): boolean {
  return deadEndSeenKnobs.shield && r.toEnd && r.shot && r.striker >= DEAD_END_SHIELD_CLEAR && r.usedMs < DEAD_END_SHIELD_MS;
}

/** 10m4's switch (the server tests' arms, cutFlee9u.itest.ts `groupend`, caveShooters20a3.itest.ts `crowd`): on by default. */
export const deadEndHeldKnobs = {
  held: (process.env.FLIGHT10M4_HELD ?? "on").trim().toLowerCase() !== "off"
};

/** 10m4: a dead end's far end this near the group (deadEnd.ts's `clear`): they stand at its walls before a block is in (a step and a zombie's reach). */
export const DEAD_END_HELD_CLEAR = 2.5;

/** 7j2's switch (the server test's arms, zombieCrowd7z.itest.ts `room`): on by default; FLIGHT7J2_SEEN=off, the line. */
export const deadEndHeldSeenKnobs = {
  seen: (process.env.FLIGHT7J2_SEEN ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 7j2: with a walking shooter in sight at the read, a dead end's far end this near the group is held (10m4's rule): the walk
 * there and its walls with the roof and the shooter's side first (seven blocks at a player's pace) are about 2.5 s, in which
 * zombies close about 5 at their pace (7z's room: 2 a second), and a zombie's reach. Every first read of z1y-s4's crowd in 7z's
 * room (the drill's places swept: 3.0 to 6.1 off) under it; the reads with a skeleton in sight that held (12.6, 17.3 off) over it.
 */
export const DEAD_END_HELD_SEEN_CLEAR = 6.5;

/**
 * 10m4 (pure): whether a dead end read is dropped as held: `held` on, a plain read (20a's: a zombie's kind below ground, not 13u's
 * wither skeletons), its far end within DEAD_END_HELD_CLEAR of the group (`clear`) and its walls there with more than
 * HELD_SIDES_MAX sides to fill (`open`: walls.ts planWalls by the terrain). The way on is through them then (the owner's 169).
 * 7j2 (deadEndHeldSeenKnobs.seen): a read with a walking shooter in sight (`seen`, 20a2's), its far end within
 * DEAD_END_HELD_SEEN_CLEAR, the same.
 */
export function deadEndHeld(r: { plain: boolean; clear: number; open: number; seen?: boolean }): boolean {
  if (!r.plain || r.open <= HELD_SIDES_MAX) return false;
  if (deadEndHeldKnobs.held && r.clear < DEAD_END_HELD_CLEAR) return true;
  return deadEndHeldSeenKnobs.seen && r.seen === true && r.clear < DEAD_END_HELD_SEEN_CLEAR;
}
