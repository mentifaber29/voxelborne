// The dragon fight at the exit portal (4k): wait on the island's ground beside the portal, go in
// under the head the moment the dragon sits, hit it until it takes off, wait again; arrows at it in
// flight meanwhile. The model decides to fight now; the timing is the body's, as for the breath.
//
// Measured in 4k's first g2 round: it sat 14 to 56 s when the bot was within about 20 blocks of the
// portal's middle and 5 s when it was farther (in the final round's nine runs the model waited 20 to
// 45 out: 186 of 187 sittings were 5 s); a sitting takes at most about 50 before it takes off (51
// in 8 s, 13 head hits, in the one sitting nothing cut short); arrows in flight did 70 to 200 in a
// whole run.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import { carriesBow, clearShot, maxShotDistance, neutralInLine, shootOnce } from "./archery";
import { DRAGON_HEAD_PART, SITTING_PHASES, dragonHead, dragonHeadStand, dragonPhase, headStandFeet, isDragon, islandKnobs, islandY, outOfDragonReach, perchY, sittingReachKnobs } from "./dragon";
import { HIT_REACH, eyesToHead, headTipStands } from "./sittingHarm";
import { breathClouds, breathKnobs, clearOf, inCloud, radiusIn, type BreathCloud } from "./breath";
import { sprintTo, stepAsideCells } from "./fireball";
import { chooseWeapon, GoalUnderHead, underHeadMovements } from "./combat";
import { isDead } from "./threats";
import { entityInReach } from "./vanilla";
import { STRIKER_FIGHT_MS, blowsOn, strikerFirst } from "./chaseStriker";
import { carriesShield, fightWithShield } from "./shield";
import { beginWait } from "./standstill";
import { REACH_AROUND, outOfLandingReach } from "./dragonReach";
import { walkInInTime } from "./dragonWalks";

/** Where to wait: this far from the portal's middle, on the island's ground (its edges are 80 and more out). */
export const WAIT_RADIUS = 9;
/**
 * 11b: where no ground WAIT_RADIUS out round the portal is out of the landing reach (not so on this
 * island: its eastern side is), the fight waits this far out instead, past the reach's 12.5: every
 * stand within 1.5 of the spot more than 13 out.
 */
export const OUT_OF_REACH_RADIUS = 14.5;
/** Shots at it in flight while waiting, from within this. */
const SHOOT_WITHIN = 40;
const SWING_MS = 650;
/**
 * 21g (docs/phases/21g.md), the portal fight in z21a (55 minutes, not one fight to its end), each off the line:
 * - `swingRecheck`: the head's reach looked at again after the look that aims the swing. The dragon turns its head while it
 *   sits (6.5 out from its middle: a quarter turn moves it 9 blocks), and the look before the swing takes a tick or more; the
 *   head out of reach by then, the swing is not made and the fight goes on (the player rule's refusal in vanilla.ts, "cannot
 *   hit entity", ended the whole fight with an error: z21a 4 times, the head 7.0 to 8.3 from the eyes; once each in z15d, z17h
 *   and z20c).
 * - `shotTurn` (reflexes.ts turnToBigShot): the dragon's shot heard is turned to in the portal fight too, as 20c4 turns to it
 *   beside any program (shotSight.ts): the fight's `fighting` kept the head from it, so in the vanilla profile its fireball
 *   came unseen and was not dodged (z21a: 22 of 26 fireballs under mc.attack not dodged, 6 of 7 under mc.wait dodged; every
 *   earlier win, before 20c4, dodged them all), and it burst at the bot: the breath's cuts.
 * - `serverDragon` (api.ts attack), OFF by default (the owner, 2026-12-06: the perception stays vanilla, it was not the
 *   cause): on, `mc.attack({ name: "ender_dragon" }, { atPortal: true })` takes the dragon from the server's data whatever
 *   the eyes see, as the fight reads its phase and place; off (the line, and the default), the eyes must see it ("no
 *   ender_dragon in sight" in the drill, the bot down in one of z21a's pits by the portal). Kept as a drill arm only.
 * - `sprintGrace` (reflexes.ts, breath.ts fightSprintingOut): the fight's own sprint out of the sitting dragon's breath (4p's
 *   step out, back in when it has gone) is let run, as a program's own walk out of a cloud is (programWalkingOut). On flat
 *   ground (z21a's island) every stand under the head lies in the breath, and the sprint was still on its way when the cloud
 *   came: the breath reflex took over and cut the fight at every breath of a sitting (the drill on z21a's island, 4 runs of
 *   600 s: 41 programs cut by the breath without the grace, 8 with it). On mcagent-eval's island the stands were over the
 *   cloud's flat box: no sprint.
 * - `noHole` (holeAt): no stand the End fight chooses is in a hole a cloud can fill: the waiting spot, the version workaround's
 *   stand (dragonSight.ts showStand), the way out of the sitting dragon's breath (its sprint's end and GoalOutOfBreath's) and
 *   the way down out of its reach (dragonReach.ts leaveDragonReach). With the island's heights only holes lie below the landing
 *   reach on z21a's flat island; the coordinator's review drill there (2026-12-07, fix arm, one run) had the bot hurt 45, down
 *   to 6, in one of z21a's own pits 10.6 out, the sitting dragon's breath falling into it.
 * - `nearOut` (21g2, docs/phases/21g2.md; nearOutCells): the fight's sprint out of the sitting dragon's breath goes sideways,
 *   across its heading, to the cell clear of the cloud that is the least way out and back (about the bot's own distance from
 *   its middle), not on out near the heading (the line: 12 to 16 out on z21a's island, 7 to 9 blocks back of the 3.3 s
 *   between the cloud's end and the next breath). Looking about, the dragon turns its head to the nearest player off its
 *   heading, so the head comes round to the bot. On the sitting's last breath (lastBreath) the cell is also out of the
 *   landing reach: it takes off there. None such: the line's ways. A sprint on such a way that stands still on the ground
 *   (a block's corner) ends after NEAR_OUT_STALL_MS.
 * - `shutWhole` (21g2, combat.ts underHeadMovements, shutLanding): the walk in under the sitting dragon's head takes no cell in
 *   its reach. The shut cells were those whose middle is within its 12.5, and a jump down was weighed by its landing's feet cell
 *   only. In the timelines of z21a's drill (the first fix arm, 4 runs) the reach reflex cut the walk in 4 times while the dragon
 *   sat: 3 jumps from the 64 ridge east of the portal onto the 63 plateau 9.5 to 10.8 out (the dragon at 66.1 to 66.2: feet
 *   62 at most), and once the bot 12.4 out in a cell whose middle is 12.55 out. Now a cell any part of which is within it, and
 *   a jump's landing by its head cell.
 * - `takeoffHold` (21g2, takeoffHold, holdStops): while the dragon takes off and for TAKEOFF_HOLD_MS from its start, the fight
 *   walks no way to its waiting spot, nor on in under the head, from out of the landing reach: the dragon flies out low over
 *   the island then, its wings' box 2 below its body (z21a: the 63 ground under a dragon at 66.1), and the walk in towards the
 *   portal went under it (the drill, fix arm run 4: from 17.5 out on 62 back onto 63, two wing hits and a throw to 72, the
 *   water bucket's drop).
 * - 22d (docs/phases/22d.md), the head's tip: dragon.ts sittingReachKnobs.headTip (the knob is the reach's, one rule for the
 *   reflex, the walks and this fight): when no stand under the head is low enough (lowStandUnderHead), the walk in goes to a
 *   stand at the head's tip (headTipCells, GoalHeadTip) instead of under it, as z22d's one sitting with hits had the bot.
 * - `lowBreath` (22d, PORTAL_LOW_BREATH; the owner's word of 2026-12-07, 22d's question 3: fight on, and at health 10 or less
 *   leave the head as the breath begins): at LOW_BREATH_HEALTH or less, while the dragon breathes (phase 5) the fight's goal is
 *   out of its clouds (the foreseen one with its margin) and out of the head's reach (GoalLeaveHead), never at the head. z22d
 *   died at 8.5 health with nothing to eat (the End has no food before the kill) in its breath in front of the head; 21b's
 *   heal hold leaves the End out while the dragon lives, as before.
 * - `ledgeCloud` (22d, PORTAL_LEDGE_CLOUD; 21g2's question 8, the fireball's cloud at the waiting spot): the waiting spot is
 *   also clear of a cloud lying a block below its ground (waitingSpot). clearOf counts a cell a block above a cloud as out of
 *   it, so a spot on a step up beside a fireball's cloud passed, and every way to it, and any stop within GoalWaitStand's 1.5
 *   of it on the ground below, ran in the cloud. The drill on mcagent-eval's island (the fix arm, run 1): twice the spot was
 *   (5, 7) at feet 62, 3.4 from the middle of a cloud at 61, and each walk there took a hurt of 4 (37 s and 330 s).
 * - `striker` (22d2, PORTAL_STRIKER; docs/phases/22d2.md, the coordinator's review of 22d): a mob at hand whose own blow landed
 *   on the bot within STRUCK_WITHIN_MS and that is in the sword's reach (chaseStriker.ts, 12h's rule for the chase; portalStriker),
 *   never the dragon, is fought first by the shield fight at hand (shield.ts fightWithShield: the shield up until its
 *   swing, the sword then), a shield carried; then the fight goes on (portalStrikerFought). The reflexes leave the hits to a
 *   program's own fight (reflexes.ts: no defend, no answer to a hit while activity.fighting), and this fight looked at the
 *   dragon alone: in the review's drill (z22d's island, the fix arm, run 1, sitting 3) an enderman struck the bot 10 times in
 *   16 s at the head's tip, 2.2 each, 17.8 to 5.3, until the low-health reflex fight_close took it at 6. The owner's rules:
 *   endermen are fought, never fled; health is never let run down into a melee; never stand without the shield.
 */
export const portalFightKnobs = {
  swingRecheck: (process.env.PORTAL_SWING_RECHECK ?? "on").trim().toLowerCase() !== "off",
  shotTurn: (process.env.PORTAL_SHOT_TURN ?? "on").trim().toLowerCase() !== "off",
  sprintGrace: (process.env.PORTAL_SPRINT_GRACE ?? "on").trim().toLowerCase() !== "off",
  serverDragon: (process.env.PORTAL_SERVER_DRAGON ?? "off").trim().toLowerCase() === "on",
  noHole: (process.env.PORTAL_NO_HOLE ?? "on").trim().toLowerCase() !== "off",
  nearOut: (process.env.PORTAL_NEAR_OUT ?? "on").trim().toLowerCase() !== "off",
  shutWhole: (process.env.PORTAL_SHUT_WHOLE ?? "on").trim().toLowerCase() !== "off",
  takeoffHold: (process.env.PORTAL_TAKEOFF_HOLD ?? "on").trim().toLowerCase() !== "off",
  lowBreath: (process.env.PORTAL_LOW_BREATH ?? "on").trim().toLowerCase() !== "off",
  ledgeCloud: (process.env.PORTAL_LEDGE_CLOUD ?? "on").trim().toLowerCase() !== "off",
  striker: (process.env.PORTAL_STRIKER ?? "on").trim().toLowerCase() !== "off"
};

/** 22d2 (portalFightKnobs.striker): the portal fight fights this striker at hand first: not the dragon, a shield carried. Pure. */
export function portalStrikerFought(striker: { name?: string } | null, shield: boolean, on = portalFightKnobs.striker): boolean {
  return on && shield && !!striker && striker.name !== "ender_dragon";
}

/**
 * 22d2: the striker at hand as chaseStriker.ts strikerAtHand has it (its own blow within STRUCK_WITHIN_MS, alive, in the sword's
 * reach), the dragon left out: a blow of its wings is a blow too, and the one that struck last would hide the mob at hand.
 */
function portalStriker(bot: Bot, now = Date.now()): Entity | null {
  const id = strikerFirst(blowsOn(bot), now, (i) => {
    const e = bot.entities[i];
    return !!e && e !== bot.entity && !isDragon(e) && e.isValid !== false && !isDead(bot, e) && entityInReach(bot, e).ok;
  });
  return id === null ? null : (bot.entities[id] ?? null);
}

/** 22d (portalFightKnobs.lowBreath): at this health or less the fight leaves the head as each breath begins. */
export const LOW_BREATH_HEALTH = 10;

/**
 * 21g (portalFightKnobs.serverDragon): an attack's target taken from the server's data whatever the eyes see: the dragon by name
 * for the portal fight (`atPortal`), which reads its phase and place so itself. A pit or the pillar between the eyes and the
 * dragon refused the fight in the vanilla profile ("no ender_dragon in sight": 18 programs in a row in the drill, the bot in one
 * of z21a's pits by the portal).
 */
export function dragonFromServer(target: { name: string }, options?: { atPortal?: boolean } | null, on = portalFightKnobs.serverDragon): boolean {
  return on && !!options?.atPortal && target.name === "ender_dragon";
}
/** Where the fight may start: on the island's ground within this of the middle. */
const START_WITHIN = 40;
/** And no lower: on mcagent-eval's island (its ground by the portal at 60 to 67); 21g: on another, moved with its perch (islandY). */
const LOWEST_START_Y = 57;
/** Not at the waiting spot after this long, while it flies: the way there is not working. */
const STUCK_MS = 30000;

export interface DragonFightResult {
  killed: boolean;
  /** Sittings it had while the fight went on; the swings at its head in them, and the hits it took there (estimated: its health falling by 6 a hit while it sat). */
  sittings: number;
  headSwings: number;
  headHits: number;
  arrows: number;
  /** Times the bot stepped out of its breath at the head to wait (4p). */
  breathWaits: number;
  /** 11r: sittings at whose scan the bot held where it stood, beyond its 20 and too far to walk in before its end. */
  scanHolds: number;
  /** Its health as the client last saw it. */
  dragonHealth: number | null;
}

function dragonOf(bot: Bot): Entity | null {
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

/**
 * The feet's height standing on the island's ground at (x, z): the highest solid block below y 80 with room above it, or null
 * (not loaded, or void). 21g: 80 and 40 are mcagent-eval's; on another island moved with its perch (islandY).
 */
export function groundAt(bot: Bot, x: number, z: number): number | null {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  const highest = Math.round(islandY(bot, 80));
  const lowest = Math.round(islandY(bot, 40));
  for (let y = highest; y > lowest; y--) {
    const below = bot.blockAt(new Vec3(fx, y - 1, fz));
    if (!below || below.boundingBox !== "block") continue;
    const feet = bot.blockAt(new Vec3(fx, y, fz));
    const head = bot.blockAt(new Vec3(fx, y + 1, fz));
    if (feet?.boundingBox === "empty" && head?.boundingBox === "empty") return y;
  }
  return null;
}

/** Bearings tried round the portal for a waiting spot out of the clouds, either way from the bot's: a 24th of a turn apart, up to half a turn. */
const SPOT_STEPS = 12;

/**
 * Where to wait: WAIT_RADIUS out from the portal's middle on the bot's side of it, or the nearest
 * spot round the portal from there that is out of every cloud for as long as the bot waits (the
 * breath module's STAY_SECONDS, the cloud's growth counted). 4p: the strafing dragon's fireball
 * burst at the spot (the bot had stepped aside), and the fight walked the bot back into its cloud,
 * 3 hits of 4 in 13 s (p2-g2).
 * 11b: and on ground out of the landing reach, the feet at 64 or lower (dragonReach.ts
 * outOfLandingReach). The island's western half is at 65 to 67 within 12.5 of the middle, in it; the
 * eastern at 61 to 64 (9 out, from about 60 degrees north of east round to 75 south). g3lean1-s1: the
 * fight waited at feet 65 and 66 on the west, and the reach reflex cut it at 23 of 24 landings, the
 * dragon 32 to 49 out and 80 to 101 up; measured, the low ground there was never hurt, and the stand
 * under the head there is above the breath's cloud. With no such ground 9 out (not loaded, or
 * another island), OUT_OF_REACH_RADIUS out.
 * 21g: the landing reach from this island's perch (dragonReach.ts perchY): on z21a's island, three lower
 * and flat at 62 and 63 round the portal, no ground 9 out is out of it. And low ground, not a hole in
 * it (lowGroundAt): there only the bot's own holes 9 out were below that reach (the charge holes, 2 deep
 * in ground at 63), the round of bearings sought them out, and the stand was in one; a fireball's cloud
 * came over it, the walk out of the breath stopped 2 steps on, and the bot died there (the drill
 * dragonLow21g, the fix's natural rhythm, run 2). On every island (the owner: nothing set to one world); with
 * islandKnobs off the one cell as before.
 * 22d (portalFightKnobs.ledgeCloud): and clear of a cloud a block below the spot's ground (a step up beside a fireball's cloud).
 */
export function waitingSpot(bot: Bot, clouds: BreathCloud[] = breathClouds(bot)): { x: number; z: number } {
  const p = bot.entity.position;
  const perch = perchY(bot);
  const bearing = Math.atan2(p.z, p.x);
  const round = (radius: number, fits: (spot: { x: number; z: number }, ground: number | null) => boolean): { x: number; z: number } | null => {
    for (let i = 0; i <= SPOT_STEPS; i++) {
      for (const side of i === 0 ? [0] : [1, -1]) {
        const b = bearing + (side * i * Math.PI) / SPOT_STEPS;
        const spot = { x: Math.cos(b) * radius, z: Math.sin(b) * radius };
        const ground = groundAt(bot, spot.x, spot.z);
        const cell = { x: Math.floor(spot.x), y: ground ?? Math.floor(p.y), z: Math.floor(spot.z) };
        // 22d (ledgeCloud): and of a cloud a block below the spot's ground, on the ground the ways to it come over.
        const clear = (c: BreathCloud): boolean => clearOf(c, cell) && (!portalFightKnobs.ledgeCloud || clearOf(c, { ...cell, y: cell.y - 1 }));
        if (fits(spot, ground) && clouds.every(clear)) return spot;
      }
    }
    return null;
  };
  // Ground not loaded counts as low, as it did before 11b. 21g (portalFightKnobs.noHole): and no hole, on either ring.
  const noHole = (spot: { x: number; z: number }): boolean => !portalFightKnobs.noHole || !holeAt(bot, spot.x, spot.z);
  const low = round(WAIT_RADIUS, (spot, ground) => ground === null || ((islandKnobs.on ? lowGroundAt(bot, spot, perch) : outOfLandingReach({ x: spot.x, y: ground, z: spot.z }, perch)) && noHole(spot)));
  return low ?? round(OUT_OF_REACH_RADIUS, (spot, ground) => ground === null || noHole(spot)) ?? { x: Math.cos(bearing) * OUT_OF_REACH_RADIUS, z: Math.sin(bearing) * OUT_OF_REACH_RADIUS };
}

/** A hole: the feet this much or more below the ground round the cell (holeAt). */
const HOLE_DEPTH = 2;

/**
 * 21g (portalFightKnobs.noHole): a hole a cloud can fill, at (x, z) (the feet at `at`, else on its ground): the feet
 * HOLE_DEPTH or more below the island's ground round it (the middle of the sixteen cells two out; fewer than eight known,
 * none). A cloud lies on the first block under its middle: one whose middle is over a hole lies in it, over the bot there,
 * and the walls hold the bot in it; the ground round a hole stays out of that cloud (its box is half a block high). z21a's island has such holes by the portal, dug in its own
 * fight (2 deep in the ground at 62 and 63, 9 to 15 out), and with the island's heights (islandKnobs) the waiting spot round
 * 14.5 out took any ground, (11, -10) among it: the review's drill had the bot hurt 45, down to 6, in one of them. The
 * natural slopes are no holes: mcagent-eval's island (src/eval/endIsland.ts's reference) has none from 6 to 17 out.
 */
export function holeAt(bot: Bot, x: number, z: number, at?: number): boolean {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  const feet = at ?? groundAt(bot, fx + 0.5, fz + 0.5);
  if (feet === null) return false;
  const ring: number[] = [];
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2) continue;
      const ground = groundAt(bot, fx + dx + 0.5, fz + dz + 0.5);
      if (ground !== null) ring.push(ground);
    }
  }
  if (ring.length < 8) return false;
  ring.sort((a, b) => a - b);
  return ring[Math.floor(ring.length / 2)] >= feet + HOLE_DEPTH;
}

/**
 * 21g: the ground round a waiting spot is low, out of the landing reach from `perch`, on the spot's cell and the eight beside
 * it (not loaded counts as low, as for the spot): a stretch of low ground, as the old island's east side, not a hole dug into
 * high ground, which the walk out of a cloud cannot leave in time (waitingSpot).
 */
export function lowGroundAt(bot: Bot, spot: { x: number; z: number }, perch: number): boolean {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const x = Math.floor(spot.x) + dx + 0.5;
      const z = Math.floor(spot.z) + dz + 0.5;
      const ground = groundAt(bot, x, z);
      if (ground !== null && !outOfLandingReach({ x, y: ground, z }, perch)) return false;
    }
  }
  return true;
}

/**
 * The stand to wait on (11b): within 1.5 of the spot on its ground, as before, and out of the landing
 * reach, the stand's middle half a block more than its 12.5 out (where the bot stops in the cell).
 * 21g: the reach from `perch`, the island's (perchY).
 */
export class GoalWaitStand extends goals.Goal {
  constructor(
    readonly x: number,
    readonly y: number,
    readonly z: number,
    readonly perch?: number
  ) {
    super();
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.hypot(node.x + 0.5 - this.x, node.y - this.y, node.z + 0.5 - this.z);
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    const outAcross = Math.hypot(node.x + 0.5, node.z + 0.5) > REACH_AROUND + 0.5;
    return this.heuristic(node) <= 1.5 && (outAcross || outOfLandingReach({ x: 0, y: node.y, z: 0 }, this.perch));
  }
}

/** A cell out of a cloud this long ahead is out of the breath (a sitting dragon's puff does not grow; a fireball's cloud a little). */
export const BREATH_OUT_SECONDS = 2;

/** The cells the bot may hit the sitting dragon's head from (GoalUnderHead's): within 1.5 of the stand under it, the eyes within 2.3 of the head's bottom, no higher than its reach allows. */
export function headStandCells(dragon: Entity): Array<{ x: number; y: number; z: number }> {
  const stand = dragonHeadStand(dragon);
  const top = Math.floor(headStandFeet(dragon.position.y));
  const low = Math.ceil(stand.y - 2.3 - 1.62);
  const cells: Array<{ x: number; y: number; z: number }> = [];
  for (let x = Math.floor(stand.x) - 2; x <= Math.floor(stand.x) + 2; x++) {
    for (let z = Math.floor(stand.z) - 2; z <= Math.floor(stand.z) + 2; z++) {
      if (Math.hypot(x + 0.5 - stand.x, z + 0.5 - stand.z) > 1.5) continue;
      for (let y = low; y <= top; y++) cells.push({ x, y, z });
    }
  }
  return cells;
}

/** How far a cell is inside a cloud's breath: across, up or down to out of it, the least (0 when out). */
function intoCloud(cloud: BreathCloud, cell: { x: number; y: number; z: number }): number {
  if (clearOf(cloud, cell, BREATH_OUT_SECONDS)) return 0;
  const across = radiusIn(cloud, BREATH_OUT_SECONDS) + 1 - Math.hypot(cell.x + 0.5 - cloud.position.x, cell.z + 0.5 - cloud.position.z);
  return Math.max(0, Math.min(across, cloud.position.y + 1 - cell.y, cell.y - (cloud.position.y - 2)));
}

/**
 * The nearest place out of the clouds and out of the sitting dragon's reach: to wait there while its breath lasts (4p).
 * 21g (portalFightKnobs.noHole, with `bot`): not in a hole (holeAt): one two below the cloud is out of it, and the next breath,
 * aimed at the bot there, falls into it.
 */
export class GoalOutOfBreath extends goals.Goal {
  constructor(
    readonly clouds: BreathCloud[],
    readonly dragon: Entity,
    readonly bot?: Bot
  ) {
    super();
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    return this.clouds.reduce((most, c) => Math.max(most, intoCloud(c, node)), 0);
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    // 22d (dragon.ts sittingReachKnobs.headTip): the reach by the head's and neck's boxes, read at the cell's middle.
    const at = sittingReachKnobs.headTip ? { x: node.x + 0.5, y: node.y, z: node.z + 0.5 } : node;
    return this.clouds.every((c) => clearOf(c, node, BREATH_OUT_SECONDS)) && outOfDragonReach(this.dragon, at) && !(this.bot && portalFightKnobs.noHole && holeAt(this.bot, node.x, node.z, node.y));
  }
}

/**
 * 22d (portalFightKnobs.lowBreath): out of the breath as GoalOutOfBreath, and away from the head: the eyes out of its reach
 * (sittingHarm.ts eyesToHead, HIT_REACH). At low health the fight leaves the head as each breath begins, a stand under it
 * over the cloud's flat box too (mcagent-eval's island), where a breath read wrong or a step up is a hurt the bot has no food
 * to heal.
 */
export class GoalLeaveHead extends GoalOutOfBreath {
  isEnd(node: { x: number; y: number; z: number }): boolean {
    return super.isEnd(node) && eyesToHead(this.dragon.position, this.dragon.yaw ?? 0, { x: node.x + 0.5, y: node.y, z: node.z + 0.5 }) > HIT_REACH;
  }
}

/**
 * 22d (dragon.ts sittingReachKnobs.headTip): the walk in to a stand at the sitting dragon's head's tip (headTipCells): one of
 * the cells, out of the clouds as GoalUnderHead's stands are.
 */
export class GoalHeadTip extends goals.Goal {
  constructor(
    readonly cells: Array<{ x: number; y: number; z: number }>,
    /** Cells in these clouds are no stand (4p). */
    readonly avoid: BreathCloud[] = []
  ) {
    super();
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    let best = Infinity;
    for (const c of this.cells) best = Math.min(best, Math.hypot(node.x - c.x, node.z - c.z) + Math.abs(node.y - c.y));
    return best === Infinity ? 0 : best;
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    return this.cells.some((c) => c.x === node.x && c.y === node.y && c.z === node.z) && this.avoid.every((c) => clearOf(c, node, BREATH_OUT_SECONDS));
  }
}

/**
 * 22d (dragon.ts sittingReachKnobs.headTip): a stand under the sitting dragon's head that the line's walk in (GoalUnderHead)
 * can take: ground within 1.5 of the stand under it (dragonHeadStand) no higher than its reach's top (headStandFeet; lower
 * ground is built up), not a hole (holeAt: the island's pits, the bot's own). Null when none of that ground is loaded.
 * z22d's island: ground at 61 under a dragon at 64.0 (the top 60), none anywhere; z21a's: 62 by the portal (the top 62), 63
 * on its plateau (none there: 21g2's sittings with no hit, the head over the plateau, the walk ending in a pit); mcagent-eval's:
 * the top 65 over ground at 61 to 66.
 */
export function lowStandUnderHead(bot: Bot, dragon: Entity): boolean | null {
  const stand = dragonHeadStand(dragon);
  const top = Math.floor(headStandFeet(dragon.position.y));
  let known = false;
  for (let x = Math.floor(stand.x) - 2; x <= Math.floor(stand.x) + 2; x++) {
    for (let z = Math.floor(stand.z) - 2; z <= Math.floor(stand.z) + 2; z++) {
      if (Math.hypot(x + 0.5 - stand.x, z + 0.5 - stand.z) > 1.5) continue;
      const ground = groundAt(bot, x + 0.5, z + 0.5);
      if (ground === null) continue;
      known = true;
      if (ground <= top && !holeAt(bot, x, z, ground)) return true;
    }
  }
  return known ? false : null;
}

/** 22d: the head's tip stands are reckoned again at most this often, or when the dragon has moved or turned. */
const TIP_READ_MS = 500;
const tipCache = new WeakMap<Bot, { at: number; key: string; cells: Vec3[] | null }>();

/**
 * 22d (dragon.ts sittingReachKnobs.headTip): where the walk in goes when no stand under the head is low enough
 * (lowStandUnderHead false): the stands at its head's tip on the island's ground (sittingHarm.ts headTipStands: the head
 * within TIP_REACH of the eyes, the cell clear of its head's and neck's grown boxes now and on its turn to the bot), none in a
 * hole, none in or over the exit portal, nearest the head first. Null: the line's stand under the head (one is low enough,
 * the ground is not loaded, or the knob is off); empty: no such stand either (the line's walk then, as before).
 */
export function headTipCells(bot: Bot, dragon: Entity): Vec3[] | null {
  if (!sittingReachKnobs.headTip) return null;
  const p = dragon.position;
  const key = `${Math.round(p.x * 10)},${Math.round(p.y * 10)},${Math.round(p.z * 10)},${Math.round((dragon.yaw ?? 0) * 20)}`;
  const now = Date.now();
  const cached = tipCache.get(bot);
  if (cached && cached.key === key && now - cached.at < TIP_READ_MS) return cached.cells;
  let cells: Vec3[] | null = null;
  if (lowStandUnderHead(bot, dragon) === false) {
    const portal = (x: number, y: number, z: number): boolean => [y - 1, y, y + 1].some((h) => bot.blockAt(new Vec3(x, h, z))?.name === "end_portal");
    const feetAt = (x: number, z: number): number | null => {
      const y = groundAt(bot, x + 0.5, z + 0.5);
      if (y === null || portal(x, y, z) || (portalFightKnobs.noHole && holeAt(bot, x, z, y))) return null;
      return y;
    };
    cells = headTipStands({ x: p.x, y: p.y, z: p.z }, dragon.yaw ?? 0, feetAt).map((s) => new Vec3(Math.floor(s.x), s.y, Math.floor(s.z)));
  }
  tipCache.set(bot, { at: now, key, cells });
  return cells;
}

/** The sitting dragon's phase while it breathes. */
const BREATHING_PHASE = 5;
/** Its phase while it takes off from the exit portal. */
export const TAKEOFF_PHASE = 4;
/**
 * 21g2 (portalFightKnobs.takeoffHold): how long from the start of its take-off the fight walks no way in to its waiting spot.
 * In z21a's drill the take-off phase lasted 1 to 2 s, and the dragon was still 16 from the portal's middle and below 67
 * half a second into the flight after it (the wing hit at 479.0 s, the throw at 479.5 s, the take-off begun at 477.5 s).
 */
export const TAKEOFF_HOLD_MS = 3000;

/**
 * 21g2 (portalFightKnobs.takeoffHold): the fight holds where it stands, no walk to its waiting spot: the dragon began its
 * take-off less than TAKEOFF_HOLD_MS ago and the feet are out of the landing reach (in it, the walk is the way out and the
 * reach reflex's).
 */
export function takeoffHold(feet: { x: number; y: number; z: number }, perch: number, takeoffAt: number | null, now: number, on = portalFightKnobs.takeoffHold): boolean {
  return on && takeoffAt !== null && now - takeoffAt < TAKEOFF_HOLD_MS && outOfLandingReach(feet, perch);
}

/**
 * 21g2 (portalFightKnobs.takeoffHold): the walks the hold stops: the one to the waiting spot, and one in under the head still
 * under way from the sitting (the drill's fix on z21a's island, run 3 at 111.4 s: up out of a pit towards the head's stand for
 * the hold's 3 s while the dragon flew out). A way out of a cloud goes on.
 */
export function holdStops(goalKind: string): boolean {
  return goalKind === "wait" || goalKind.startsWith("head");
}
/** Its breath's cloud: this radius, this far out in front of its head (the game's, measured in 4p). */
const BREATH_RADIUS = 5;
const BREATH_OUT = 2.5;
/**
 * Its place foreseen from the client's head is off by a block or so (the dragon turns a little as it
 * begins: 1.2 off in 4p's server test), so the foreseen cloud is taken this much wider.
 */
const FORESEEN_MARGIN = 1.5;
/** The foreseen cloud's id (comingBreath): no entity's. */
const FORESEEN_ID = -1;

/**
 * Its breath about to come: it has begun breathing (phase 5) and the cloud is not there yet. The
 * cloud comes half a second after the phase (511 and 507 ms measured, 4p) and first hurts a second
 * after that, where the game puts it: radius 5, 2.5 out in front of the head, on the first block
 * below the head's middle there. Null when it is not breathing, or that ground is not loaded.
 */
export function comingBreath(bot: Bot, dragon: Entity): BreathCloud | null {
  if (dragonPhase(bot, dragon) !== BREATHING_PHASE) return null;
  const head = dragonHead(dragon);
  const out = new Vec3(head.x - dragon.position.x, 0, head.z - dragon.position.z);
  const length = Math.hypot(out.x, out.z) || 1;
  const x = head.x + (out.x / length) * BREATH_OUT;
  const z = head.z + (out.z / length) * BREATH_OUT;
  for (let y = Math.floor(head.y + 0.5); y > head.y - 24; y--) {
    const block = bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
    if (!block) return null;
    if (block.name !== "air" && block.name !== "cave_air" && block.name !== "void_air") return { id: FORESEEN_ID, position: new Vec3(x, y + 1, z), radius: BREATH_RADIUS + FORESEEN_MARGIN, growth: 0 };
  }
  return null;
}

/**
 * Where to go at the sitting dragon (4p). Sitting, it breathes a cloud of radius 5 centred 2.5 out
 * in front of its head, for the 10 s of its breath; the stand under the head is in it. A player
 * swinging at the head steps out of it while it is there and back in when it has gone: under the
 * head on a stand out of every cloud ("head", a stand above the cloud's flat box counts), or, when
 * the clouds are over every stand there, the nearest place out of them to wait ("breath").
 * 21g2 (breathKnobs.firstRadius): the bot standing in a cloud is "breath" too, a stand by the head out of it or not.
 * 22d (dragon.ts sittingReachKnobs.headTip): with no stand under the head low enough, the stands at its tip (headTipCells:
 * `tip` true). 22d (portalFightKnobs.lowBreath): at LOW_BREATH_HEALTH or less while it breathes, away from the head
 * (GoalLeaveHead) out of every cloud, the foreseen one with its margin.
 */
export function sittingDragonGoal(bot: Bot, dragon: Entity, seen: BreathCloud[] = breathClouds(bot)): { kind: "head" | "breath"; goal: goals.Goal; clouds: BreathCloud[]; tip?: boolean } {
  const stand = dragonHeadStand(dragon);
  const top = Math.floor(headStandFeet(dragon.position.y));
  // The breath it has begun is left before its cloud comes: half a second more to step out.
  const coming = comingBreath(bot, dragon);
  const clouds = coming && !seen.some((c) => Math.hypot(c.position.x - coming.position.x, c.position.z - coming.position.z) < 3) ? [...seen, coming] : seen;
  if (lowBreathNow(bot, dragon)) return { kind: "breath", goal: new GoalLeaveHead(clouds, dragon, bot), clouds };
  const tip = headTipCells(bot, dragon);
  const stands: Array<{ x: number; y: number; z: number }> = tip && tip.length > 0 ? tip : headStandCells(dragon);
  const nearStand = (c: BreathCloud): boolean =>
    tip && tip.length > 0 ? tip.some((cell) => Math.hypot(c.position.x - cell.x - 0.5, c.position.z - cell.z - 0.5) <= radiusIn(c, BREATH_OUT_SECONDS) + 3) : Math.hypot(c.position.x - stand.x, c.position.z - stand.z) <= radiusIn(c, BREATH_OUT_SECONDS) + 3;
  const near = clouds.filter((c) => nearStand(c) || !clearOf(c, bot.entity.position.floored(), BREATH_OUT_SECONDS));
  const atTip = !!tip && tip.length > 0;
  const head = (): goals.Goal => (atTip ? new GoalHeadTip(tip!, near) : new GoalUnderHead(stand.x, top, stand.z, stand.y, near));
  if (near.length === 0) return { kind: "head", goal: head(), clouds: near, tip: atTip };
  const free = stands.some((cell) => near.every((c) => clearOf(c, cell, BREATH_OUT_SECONDS)));
  // 21g2 (docs/phases/21g2.md, breathKnobs.firstRadius): out of the cloud first. The breath read as growing from the 3 taken
  // before its data (the line) took in every stand within 8 of its middle, so a breath over the bot at the head read as over
  // the stands by it too; at its true radius a stand by the head read free while the bot stood 3.8 in, and the attack at the
  // head hit on in the cloud (the breath reflex's grace there), hurt twice, till the reflex cut it (dragon.itest's 4p test).
  const inIt = breathKnobs.firstRadius && near.some((c) => !clearOf(c, bot.entity.position.floored(), BREATH_OUT_SECONDS));
  return free && !inIt ? { kind: "head", goal: head(), clouds: near, tip: atTip } : { kind: "breath", goal: new GoalOutOfBreath(near, dragon, bot), clouds: near, tip: atTip };
}

/** 22d (portalFightKnobs.lowBreath): the bot at LOW_BREATH_HEALTH or less and the sitting dragon breathing (phase 5). */
export function lowBreathNow(bot: Bot, dragon: Entity, on = portalFightKnobs.lowBreath): boolean {
  return on && bot.health <= LOW_BREATH_HEALTH && dragonPhase(bot, dragon) === BREATHING_PHASE;
}

/**
 * The way out of its breath: as under the head (the reach shut), but no digging. A way out dug down
 * under the cloud's box took the pathfinder over a second with the sword in hand, and the cloud hurt
 * (4p's server test); a walk, a drop or a block placed to stand on is quicker.
 */
export function breathMovements(usual: Movements, dragon: Entity): Movements {
  const m = underHeadMovements(usual, dragon);
  m.canDig = false;
  return m;
}

/** The longest sprint out of the sitting dragon's breath. */
const BREATH_SPRINT_MS = 2000;

/** 21g2 (portalFightKnobs.nearOut): the straight ways tried round the bot, a 32nd of a turn apart. */
const NEAR_OUT_WAYS = 32;
/** Sideways: the way at least this far round from the dragon's heading, either side (straight out along it is not sideways). */
const NEAR_OUT_ACROSS = Math.cos((50 * Math.PI) / 180);
/** The longest way out tried, in blocks (1.9 s of a sprint). */
const NEAR_OUT_LONGEST = 9;
/**
 * 21g2: a near way's sprint that has stood this long on the ground ends (fireball.ts `sprintStalled`): the fight reads the
 * clouds again and sprints anew or walks out with the pathfinder (its ways go round a corner).
 */
export const NEAR_OUT_STALL_MS = 300;
/**
 * Out of where the cloud hurts within this many blocks of the way (1.35 s with the sprint's start): the game hurts a body whose
 * middle is within 5 of the cloud's (radius 5), first 1.5 s after the breath begins (4p: the cloud half a second after the
 * phase, a second before its first hurt). The foreseen cloud's middle was within 0.4 of the real one's in the drill (base1).
 */
const NEAR_OUT_HURT_WITHIN = 6.2;
/** Where a cloud hurts, from its middle: its radius then (the foreseen one's without its margin) and this, the body's half and the foreseen middle's error. */
const NEAR_OUT_HURT_MARGIN = 0.7;
/** A sprint covers this many blocks a second (the pathfinder's sprint), and starts this late. */
const SPRINT_SPEED = 5.6;
const SPRINT_START_S = 0.25;
const NEAR_BURNING = new Set(["fire", "soul_fire", "lava", "magma_block"]);

/**
 * 21g2: the clouds as the near way out reckons a cell clear of them: the breath foreseen (comingBreath) at the breath's own
 * radius, 5, not with the margin of its place (1.5) on top: clearOf's block beyond the radius covers that (the foreseen middle
 * within 0.4 of the real one's in the drill, base1), and with the margin the near cell lay 7.5 from the foreseen middle, 12 to
 * 14 out from the dragon on z21a's island (the drill's first fix arm, v1), too far for its head to come round to the bot.
 */
export function nearClouds(clouds: BreathCloud[]): BreathCloud[] {
  return clouds.map((c) => (c.id === FORESEEN_ID ? { ...c, radius: c.radius - FORESEEN_MARGIN } : c));
}

/**
 * 21g2 (docs/phases/21g2.md, portalFightKnobs.nearOut): the near way out of the sitting dragon's breath, sideways: cells to
 * sprint to, each at the end of a straight way across the dragon's heading (50 degrees or more off it, either side) on which
 * every step is a standing place on the level or a block down (never up: a jump by the sitting dragon takes the head into its
 * reach, p7-g2; never past an edge: a floor under every step), out of the sitting dragon's reach (outOfDragonReach, every
 * step, as the reach reflex reckons it) and out of every other cloud; the cell itself the first on the way clear of every
 * cloud as it will be when the bot is there and 2 s on (clearOf with the time of the sprint: a fireball's cloud grows, the
 * breath's does not; the breath foreseen at its own radius, nearClouds), at most NEAR_OUT_LONGEST blocks away, not a hole (holeAt, noHole) and no nearer the dragon's middle
 * than the bot is (4p: not in under its neck). Cheapest first: the way out and the way back in, which after the dragon's
 * turn to the bot is what the cell is farther out from its middle than the bot is now (a block down a little more). Empty
 * when there is none.
 * `landing`, the island's perch (perchY) on the sitting's last breath (lastBreath): the cell also out of the landing dragon's
 * reach (outOfLandingReach, as 21g's waiting stand), for it takes off where its fourth breath ends, with the bot still there.
 * `sideways` false: any way, by the same rules (sprintOutOfBreath's second try, before the line's ways: the line's sprint, a
 * block up allowed and the reach looked at only at its end, stopped a block up in the sitting dragon's reach on mcagent-eval's
 * island, at the first cell above the cloud's box, and the reach reflex's way out of there took 12 health; drill line-eval run 2).
 * Why: on z21a's island the line's sprint (stepAsideCells, any of 16 ways, the nearest) went on out near the heading, 12 to
 * 16 out (the bot hits the head from its outer side, where the breath's middle falls), and back the same way when the breath
 * had gone: 7 to 9 blocks of the 3.3 s between the cloud's end and the next breath. Looking about (the game's scan, phase
 * 6, its first 25 ticks) the dragon turns to the nearest player within 20 more than 10 degrees off its heading, the faster
 * the nearer that player is to its head; one straight out along the heading it does not turn to. Sideways at the bot's own
 * distance from its middle, the head comes round to the bot, and the bot is at the head again with no way back.
 */
export function nearOutCells(bot: Bot, clouds: BreathCloud[], dragon: Entity, landing: number | null = null, sideways = true): Vec3[] {
  const p = bot.entity.position;
  const feet = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z));
  const head = dragonHead(dragon);
  const hx = head.x - dragon.position.x;
  const hz = head.z - dragon.position.z;
  const hl = Math.hypot(hx, hz) || 1;
  const fromDragon = (x: number, z: number): number => Math.hypot(x - dragon.position.x, z - dragon.position.z);
  const now = fromDragon(p.x, p.z);
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const open = (c: Vec3): boolean => {
    const b = bot.blockAt(c);
    return !!b && b.boundingBox === "empty" && !NEAR_BURNING.has(b.name) && b.name !== "water" && b.name !== "end_portal";
  };
  // A standing place at (x, z) on the level of `y` or a block down (the way down open at the head's height on the level).
  const standAt = (x: number, y: number, z: number): Vec3 | null => {
    for (const dy of [0, -1]) {
      const q = new Vec3(x, y + dy, z);
      if (dy === -1 && !open(new Vec3(x, y + 1, z))) continue;
      if (open(q) && open(q.offset(0, 1, 0)) && solid(q.offset(0, -1, 0)) && !NEAR_BURNING.has(bot.blockAt(q.offset(0, -1, 0))?.name ?? "")) return q;
    }
    return null;
  };
  const others = clouds.filter((c) => !inCloud(c, p, 0));
  const sure = nearClouds(clouds);
  const found: Array<{ cell: Vec3; cost: number }> = [];
  for (let k = 0; k < NEAR_OUT_WAYS; k++) {
    const a = (k * 2 * Math.PI) / NEAR_OUT_WAYS;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    if (sideways && Math.abs((dx * hx + dz * hz) / hl) > NEAR_OUT_ACROSS) continue;
    let last = feet;
    let end: Vec3 | null = null;
    let hurtOut: number | null = null;
    for (let s = 0.5; s <= NEAR_OUT_LONGEST + 0.5; s += 0.5) {
      const x = Math.floor(p.x + dx * s);
      const z = Math.floor(p.z + dz * s);
      if (x === last.x && z === last.z) continue;
      const c = standAt(x, last.y, z);
      if (!c || !outOfDragonReach(dragon, c.offset(0.5, 0, 0.5)) || others.some((cl) => inCloud(cl, c.offset(0.5, 0, 0.5), 1))) break;
      last = c;
      const walked = Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z);
      const seconds = SPRINT_START_S + walked / SPRINT_SPEED + BREATH_OUT_SECONDS;
      if (hurtOut === null && clouds.every((cl) => clearOf(cl, c, 0) || Math.hypot(c.x + 0.5 - cl.position.x, c.z + 0.5 - cl.position.z) > radiusIn(cl, SPRINT_START_S + walked / SPRINT_SPEED) - (cl.id === FORESEEN_ID ? FORESEEN_MARGIN : 0) + NEAR_OUT_HURT_MARGIN)) hurtOut = walked;
      // On the last breath on out to the first such cell out of the landing reach too.
      if (sure.every((cl) => clearOf(cl, c, seconds)) && (landing === null || outOfLandingReach(c.offset(0.5, 0, 0.5), landing))) {
        end = c;
        break;
      }
    }
    if (!end || hurtOut === null || hurtOut > NEAR_OUT_HURT_WITHIN) continue;
    const walk = Math.hypot(end.x + 0.5 - p.x, end.z + 0.5 - p.z);
    const across = fromDragon(end.x + 0.5, end.z + 0.5);
    if (walk > NEAR_OUT_LONGEST || across < now - 0.5) continue;
    if (portalFightKnobs.noHole && holeAt(bot, end.x, end.z, end.y)) continue;
    found.push({ cell: end, cost: walk + Math.max(0, across - now) + (feet.y - end.y) * 0.5 });
  }
  return found.sort((x, y) => x.cost - y.cost).map((x) => x.cell);
}

/** A sitting has this many breaths; it takes off where the last ends (the game's flame count). */
export const SITTING_BREATHS = 4;

/**
 * 21g2 (nearOutCells' `landing`): the breath under way may be the sitting's last, after which the dragon takes off: the fourth
 * this fight has seen begin in the sitting, or any when the fight did not see the sitting begin (`seen` null: started while it
 * sat, a program after a cut).
 */
export function lastBreath(seen: number | null): boolean {
  return seen === null || seen >= SITTING_BREATHS;
}

/**
 * Out of the sitting dragon's breath by a straight sprint, the nearest way out, when there is one on
 * foot (the fireball's dodge's ways: standing places, never past an edge, never into another cloud
 * nor the dragon's reach), and not in under its neck: no nearer its middle than the bot is. The
 * pathfinder's walk took 0.9 s from in front of the head (4p's server test), and a sprint straight
 * out from the breath's middle ran in under the neck, where the dragon hit the bot; its first hurt
 * comes 1 s after the cloud. False when there is no such way.
 */
export async function sprintOutOfBreath(ctx: ActionContext, clouds: BreathCloud[], dragon: Entity, last = true): Promise<boolean> {
  const { bot } = ctx;
  const p = bot.entity.position.clone();
  const cloud = clouds.find((c) => !clearOf(c, p.floored(), BREATH_OUT_SECONDS));
  if (!cloud) return true;
  const reach = radiusIn(cloud, BREATH_OUT_SECONDS) + 1.05;
  const fromDragon = (x: number, z: number): number => Math.hypot(x - dragon.position.x, z - dragon.position.z);
  const now = fromDragon(p.x, p.z);
  // 21g2 (portalFightKnobs.nearOut): sideways, the least way out and back (nearOutCells); none, any way by its rules; none, the line's ways.
  const landing = last ? perchY(bot) : null;
  let near = portalFightKnobs.nearOut ? nearOutCells(bot, clouds, dragon, landing) : [];
  let way = near.length > 0 ? "sideways " : "";
  if (portalFightKnobs.nearOut && near.length === 0) {
    near = nearOutCells(bot, clouds, dragon, landing, false);
    if (near.length > 0) way = "near ";
  }
  // 21g (portalFightKnobs.noHole): never down into a hole (stepAsideCells takes drops of up to 3).
  const cells = near.length > 0 ? near : stepAsideCells(bot, cloud.position, reach, null, clouds).filter((c) => fromDragon(c.x + 0.5, c.z + 0.5) >= now - 0.5 && !(portalFightKnobs.noHole && holeAt(bot, c.x, c.z, c.y)));
  const started = Date.now();
  const note = (what: string): void => {
    const log = breathSteps.get(bot) ?? [];
    log.push(`${Math.round(started / 100) / 10}: from (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), the cloud ${cloud.id} at (${cloud.position.x.toFixed(1)}, ${cloud.position.z.toFixed(1)}) radius ${cloud.radius}: ${what}`);
    breathSteps.set(bot, log.slice(-20));
  };
  if (cells.length === 0) {
    note("no straight way out");
    return false;
  }
  // Out on the ground, not at the top of the sprint's first jump (over the cloud's flat box for a
  // moment: the first server tests' sprints stopped there, 0.7 blocks on, still in it).
  const target = cells[0];
  const done = (): boolean => {
    const q = bot.entity.position;
    // 21g2: the near way's on the ground only (its steps a block down: in the air the target's height is not where the bot is;
    // the line's sprint to a cell 3 down was done after 58 ms, the bot still in the cloud, hurt: drill line-eval run 1).
    if (near.length > 0 && !bot.entity.onGround) return false;
    const y = bot.entity.onGround ? Math.floor(q.y + 0.01) : Math.min(Math.floor(p.y + 0.01), target.y);
    return (near.length > 0 ? nearClouds(clouds) : clouds).every((c) => clearOf(c, { x: Math.floor(q.x), y, z: Math.floor(q.z) }, BREATH_OUT_SECONDS));
  };
  const out = await sprintTo(ctx, target, done, BREATH_SPRINT_MS, undefined, near.length > 0 ? NEAR_OUT_STALL_MS : 0);
  const q = bot.entity.position;
  note(`${way}to (${target.x}, ${target.y}, ${target.z}), ${out ? "out" : "not out"} after ${Date.now() - started} ms at (${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)})`);
  return out;
}

/** The last sprints out of a sitting dragon's breath, for the tests and the record. */
const breathSteps = new WeakMap<Bot, string[]>();
export function lastBreathSteps(bot: Bot): string[] {
  return breathSteps.get(bot) ?? [];
}

/**
 * 22d (docs/phases/22d.md): a sitting as the portal fight saw it, told to the trace ("portal_sitting", runner.ts) as it ends:
 * the dragon took off, or the fight ended in it (cut by a reflex, its time, the kill). z22d's 40 sittings after the crystals
 * were read from the bot's places and the dragon's health in the world's file; nothing in the trace said which sitting had
 * hits, what the fight did in it, or what ended the program in it. Nothing in the body reads it.
 */
export interface SittingTally {
  /** When it began (ms since the epoch), and whether the fight saw it begin. */
  t: number;
  seenBegin: boolean;
  dragonHealth: number | null;
  swings: number;
  hits: number;
  health: number;
  lowest: number;
  /** The fight's loops in it by what it did: "head" (under the head), "tip" (at its tip), "breath", "leave" (lowBreath), "hold" (the scan's); 22d2: "striker" (a striker at hand fought first, portalFightKnobs.striker). */
  kinds: Record<string, number>;
  breathSprints: number;
  /** Where the bot stood as it began, and how far from the dragon's middle. */
  from: string;
}

function openSitting(bot: Bot, result: DragonFightResult, notSeen: boolean): SittingTally {
  const p = bot.entity.position;
  const d = dragonOf(bot);
  const across = d ? Math.round(Math.hypot(p.x - d.position.x, p.z - d.position.z) * 10) / 10 : null;
  return { t: Date.now(), seenBegin: !notSeen, dragonHealth: result.dragonHealth, swings: result.headSwings, hits: result.headHits, health: bot.health, lowest: bot.health, kinds: {}, breathSprints: 0, from: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})${across !== null ? ` ${across} out` : ""}` };
}

function tellSitting(bot: Bot, sit: SittingTally, result: DragonFightResult, dragonHealth: number | null, ended: string): void {
  const lost = sit.dragonHealth !== null && dragonHealth !== null ? Math.round((sit.dragonHealth - dragonHealth) * 10) / 10 : null;
  const record = {
    seconds: Math.round((Date.now() - sit.t) / 100) / 10,
    seenBegin: sit.seenBegin,
    dragonHealth: sit.dragonHealth,
    lost,
    swings: result.headSwings - sit.swings,
    headHits: result.headHits - sit.hits,
    health: Math.round(sit.health * 10) / 10,
    lowest: Math.round(sit.lowest * 10) / 10,
    healthEnd: Math.round(bot.health * 10) / 10,
    kinds: sit.kinds,
    breathSprints: sit.breathSprints,
    from: sit.from,
    ended: ended.slice(0, 160)
  };
  (bot as unknown as { emit(event: string, data: unknown): void }).emit("portal_sitting", record);
}

function healthOf(bot: Bot, dragon: Entity): number | null {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).ender_dragon?.metadataKeys;
  const at = keys ? keys.indexOf("health") : -1;
  const value = at >= 0 ? (dragon.metadata as unknown[] | undefined)?.[at] : undefined;
  return typeof value === "number" ? value : null;
}

/**
 * Fights the dragon at the exit portal until it is dead or `timeoutMs` is over: waits on the ground
 * WAIT_RADIUS out from the portal's middle on the bot's side of it (shooting at it in flight when a
 * bow is carried and it comes within 40), and the moment it sits goes in under its head (building up
 * to the height its head and neck do not reach, no higher) and hits the head until it takes off.
 */
export async function fightDragonAtPortal(ctx: ActionContext, timeoutMs = 600000): Promise<DragonFightResult> {
  const { bot } = ctx;
  const weapon = chooseWeapon(bot);
  if (!weapon) throw new ActionError("missing_item", "no sword or axe to hit the dragon's head with");
  // From the island's ground near the portal only (4k: one started on the arrival platform, and the
  // way to the waiting spot dug in under the island, where it waited 540 s for nothing).
  const start = bot.entity.position;
  if (Math.hypot(start.x, start.z) > START_WITHIN || start.y < islandY(bot, LOWEST_START_Y)) {
    throw new ActionError("unreachable", `the fight at the portal starts on the island's ground within ${START_WITHIN} blocks of the portal's middle (the bot is ${Math.round(Math.hypot(start.x, start.z))} out at y ${Math.round(start.y)}): go there first, with a y`);
  }
  const deadline = Date.now() + timeoutMs;
  const usual = bot.pathfinder.movements;
  const result: DragonFightResult = { killed: false, sittings: 0, headSwings: 0, headHits: 0, arrows: 0, breathWaits: 0, scanHolds: 0, dragonHealth: null };
  let wasSitting = false;
  /** 11r: the scan (phase 6) under way: when this loop first saw it. */
  let scanSince: number | null = null;
  let lastPhase: number | null = null;
  /** 21g2: the breaths this fight has seen begin in the sitting under way; null when it did not see the sitting begin. */
  let breathsSeen: number | null = null;
  /** 21g2 (takeoffHold): when this loop first saw the take-off under way begin. */
  let takeoffAt: number | null = null;
  let lastSwing = 0;
  let awaySince: number | null = null;
  /** The last sprint out of its breath (at most one in 3 s; the pathfinder's walk after it). */
  let breathSprintAt = 0;
  let breathSprintFor = "";
  /** The pathfinder's goal is set again at most once a second (each set starts its path over). */
  let goalAt = 0;
  let goalKind = "";
  const setGoal = (kind: string, set: () => void): void => {
    if (kind === goalKind && Date.now() - goalAt < 1000) return;
    goalKind = kind;
    goalAt = Date.now();
    set();
  };
  /** 22d: the sitting under way, for its record (portal_sitting); what ended the fight, for the record of one it cut. */
  let sit: SittingTally | null = null;
  let endedBy = "the fight's end";
  const closeSitting = (ended: string, dragonHealth: number | null): void => {
    if (sit) tellSitting(bot, sit, result, dragonHealth, ended);
    sit = null;
  };
  ctx.activity.fighting = true;
  // 11h: the version workaround's reflex (dragonSight.ts show_to_dragon) leaves this fight be: it waits on a stand in the open.
  ctx.activity.portalFight = true;
  // 10k: the fight waits for the sittings at its spot and hits the head under them: a wait of its own (standstill.ts),
  // not while it is away from the spot with the dragon in flight (that way has its own STUCK_MS).
  const endWait = beginWait(bot, "the dragon's sittings waited for at the portal", () => {
    const p = bot.entity?.position;
    if (!p) return false;
    if (wasSitting) return true;
    const spot = waitingSpot(bot);
    return Math.hypot(p.x - spot.x, p.z - spot.z) <= 2.5 && outOfLandingReach(p, perchY(bot));
  });
  try {
    for (;;) {
      throwIfAborted(ctx);
      // 22d2 (portalFightKnobs.striker): a mob at hand that struck the bot (an enderman at the head's tip) is fought first, with
      // the shield, then the fight goes on; never the dragon.
      const striker = portalFightKnobs.striker ? portalStriker(bot) : null;
      if (striker && portalStrikerFought(striker, carriesShield(bot))) {
        stopNavigation(bot);
        goalKind = "";
        if (sit) sit.kinds.striker = (sit.kinds.striker ?? 0) + 1;
        const startedAt = Date.now();
        let fought: { killed: boolean; text: string } | null = null;
        try {
          fought = await fightWithShield(ctx, striker.id, weapon, Math.max(1000, Math.min(STRIKER_FIGHT_MS, deadline - Date.now())));
        } finally {
          bot.emit("portal_striker" as never, { name: striker.name ?? "a mob", id: striker.id, startedAt, seconds: Math.round((Date.now() - startedAt) / 100) / 10, killed: fought?.killed ?? false, text: fought?.text ?? "cut" } as never);
        }
        if (Date.now() > deadline) throw new ActionError("timeout", `the dragon is still alive after ${Math.round(timeoutMs / 1000)} s`, { ...result });
        continue;
      }
      const dragon = dragonOf(bot);
      if (!dragon) {
        // Gone from the client: dead (its body fades), or out of sight far off.
        if (result.dragonHealth !== null && result.dragonHealth <= 1) result.killed = true;
        if (result.killed) {
          endedBy = "killed";
          return result;
        }
      } else {
        const health = healthOf(bot, dragon);
        const phase = dragonPhase(bot, dragon);
        // A hit it took at the head: its health falling while it sits (arrows do nothing then).
        // Head hits, estimated from its health falling while it sits: a sword's hit on the head took 6
        // (4k, 4l), one on the body 1.5; two hits between updates are a fall of 12.
        if (health !== null && result.dragonHealth !== null && health < result.dragonHealth - 4 && phase !== null && SITTING_PHASES.has(phase)) result.headHits += Math.max(1, Math.round((result.dragonHealth - health) / 6));
        result.dragonHealth = health ?? result.dragonHealth;
        if (isDead(bot, dragon) || phase === 9 || (result.dragonHealth !== null && result.dragonHealth <= 0)) {
          result.killed = true;
          endedBy = "killed";
          return result;
        }
        const sitting = phase !== null && SITTING_PHASES.has(phase);
        if (sitting && !wasSitting) {
          result.sittings += 1;
          breathsSeen = lastPhase === null ? null : 0;
          sit = openSitting(bot, result, lastPhase === null);
        }
        if (!sitting && wasSitting) closeSitting(`phase ${phase ?? "none"}`, result.dragonHealth);
        if (sit) sit.lowest = Math.min(sit.lowest, bot.health);
        if (phase === BREATHING_PHASE && lastPhase !== BREATHING_PHASE && breathsSeen !== null) breathsSeen += 1;
        if (phase === TAKEOFF_PHASE && lastPhase !== TAKEOFF_PHASE) takeoffAt = Date.now();
        wasSitting = sitting;
        if (phase === 6 && lastPhase !== 6) scanSince = Date.now();
        if (phase !== 6) scanSince = null;
        lastPhase = phase;
        if (sitting && !walkInInTime(bot.entity.position, dragon.position, phase, scanSince, Date.now(), bot.getControlState("sneak"))) {
          // 11r (dragonWalks.ts, the owner's word): its scan ends before the walk in under the head reaches its 20, and it
          // charges whoever it has seen beyond that at the end (g3few8-2: the walk in from 39 was charged at 27, thrown
          // 120 blocks): held where it stands, the charge the hole's (charge_hole); in again once it is found or flies.
          awaySince = null;
          if (sit) sit.kinds.hold = (sit.kinds.hold ?? 0) + 1;
          if (goalKind !== "hold for the scan") {
            result.scanHolds += 1;
            stopNavigation(bot);
            goalKind = "hold for the scan";
            goalAt = Date.now();
          }
        } else if (sitting) {
          awaySince = null;
          const head = { id: dragon.id + DRAGON_HEAD_PART } as Entity;
          const inReach = entityInReach(bot, head);
          const where = sittingDragonGoal(bot, dragon);
          if (sit) {
            const k = where.kind === "breath" ? (lowBreathNow(bot, dragon) ? "leave" : "breath") : where.tip ? "tip" : "head";
            sit.kinds[k] = (sit.kinds[k] ?? 0) + 1;
          }
          if (where.kind === "breath") {
            // Its breath over every stand under the head (4p): out of it at once (it first hurts a
            // second after it comes), waiting there, hitting the head from there if it reaches.
            if (goalKind !== "breath") result.breathWaits += 1;
            const inside = !where.clouds.every((c) => clearOf(c, bot.entity.position.floored(), BREATH_OUT_SECONDS));
            // Once a 3 s, and again when its cloud has come where the one foreseen was not.
            const ids = where.clouds.map((c) => c.id).sort().join(",");
            let sprinted = false;
            if (inside && bot.entity.onGround && (Date.now() - breathSprintAt > 3000 || ids !== breathSprintFor)) {
              sprinted = true;
              breathSprintAt = Date.now();
              breathSprintFor = ids;
              // 21g (portalFightKnobs.sprintGrace): the breath reflex leaves this sprint be for its time.
              ctx.activity.breathSprintUntil = Date.now() + BREATH_SPRINT_MS + 250;
              if (sit) sit.breathSprints += 1;
              try {
                await sprintOutOfBreath(ctx, where.clouds, dragon, lastBreath(breathsSeen));
              } finally {
                ctx.activity.breathSprintUntil = 0;
              }
            }
            // 21g2 (nearOut): after the sprint the clouds are read again before the walk's goal is set: by then the cloud has
            // come where the foreseen one was, and a goal out of the foreseen one (its margin on top) walked the bot on.
            if (sprinted && portalFightKnobs.nearOut) continue;
            setGoal("breath", () => {
              bot.pathfinder.setMovements(breathMovements(usual, dragon));
              bot.pathfinder.setGoal(where.goal, false);
            });
          } else if (!inReach.ok || !where.clouds.every((c) => clearOf(c, bot.entity.position.floored(), BREATH_OUT_SECONDS))) {
            // Under the head: it turns to whoever is near while it sits, so the spot moves with it;
            // a stand there out of the clouds.
            // 22d (headTip): "head tip" at a stand at its tip (holdStops reads "head" first as before).
            setGoal(`${where.tip ? "head tip" : "head"}${where.clouds.length > 0 ? ", out of the breath" : ""}`, () => {
              bot.pathfinder.setMovements(underHeadMovements(usual, dragon));
              bot.pathfinder.setGoal(where.goal, false);
            });
          } else if (bot.entity.onGround && bot.pathfinder.isMoving()) {
            // At the head, standing: stay (as attack does, 4n: a goal set again there kept the bot
            // building). In reach at the top of a jump while it builds up, it carries on.
            stopNavigation(bot);
            goalKind = "";
          }
          if (inReach.ok) {
            // Not while it waits out a breath (4p): the breath reflex's grace at the head is for
            // hits in the breath, and the reflex is the way out should the fight's own step fail.
            if (where.kind !== "breath") ctx.activity.atDragonHead = Date.now();
            if (bot.heldItem?.name !== weapon) {
              // Not in the air nor while it builds up: the hand stays with the pathfinder's block (as
              // in attack, 4n: the sword and the block in turn every tick or two, the block not placed).
              if (bot.entity.onGround && !bot.pathfinder.isMoving()) {
                await equipUnlocked(ctx, weapon);
                lastSwing = Date.now();
              }
            } else if (Date.now() - lastSwing >= SWING_MS) {
              await bot.lookAt(inReach.point, true);
              lastSwing = Date.now();
              // 21g: not when the head has turned out of reach during the look (portalFightKnobs.swingRecheck).
              if (!portalFightKnobs.swingRecheck || entityInReach(bot, head).ok) {
                bot.attack(head);
                result.headSwings += 1;
              }
            }
          }
        } else {
          // Waiting beside the portal, on the bot's side of it, out of the clouds.
          const p = bot.entity.position;
          const spot = waitingSpot(bot);
          // 11b: and out of the landing reach (a stand beside the spot a block higher is in it).
          const atSpot = Math.hypot(p.x - spot.x, p.z - spot.z) <= 2.5 && outOfLandingReach(p, perchY(bot));
          if (takeoffHold(p, perchY(bot), takeoffAt, Date.now())) {
            // 21g2 (portalFightKnobs.takeoffHold): the dragon taking off flies out low over the island; no walk in under it.
            awaySince = null;
            if (holdStops(goalKind)) {
              stopNavigation(bot);
              goalKind = "";
            }
          } else if (!atSpot) {
            awaySince ??= Date.now();
            if (Date.now() - awaySince > STUCK_MS) {
              throw new ActionError("stuck", `could not get to the waiting spot ${WAIT_RADIUS} out from the portal in ${STUCK_MS / 1000} s (at ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`, { ...result });
            }
            setGoal("wait", () => {
              bot.pathfinder.setMovements(usual);
              // On the ground there: a goal without a height is met on a bridge at a tower's height too.
              const ground = groundAt(bot, spot.x, spot.z);
              bot.pathfinder.setGoal(ground !== null ? new GoalWaitStand(spot.x, ground, spot.z, perchY(bot)) : new goals.GoalNearXZ(spot.x, spot.z, 1.5), false);
            });
          } else {
            awaySince = null;
            if (!bot.pathfinder.isMoving() && carriesBow(bot) && dragon.position.distanceTo(p) <= Math.min(SHOOT_WITHIN, maxShotDistance(dragon)) && clearShot(bot, dragon) && !neutralInLine(bot, dragon)) {
              stopNavigation(bot);
              goalKind = "";
              const shot = await shootOnce(ctx, dragon);
              if (!shot.held) result.arrows += 1;
              await equipUnlocked(ctx, weapon);
            }
          }
        }
      }
      if (Date.now() > deadline) throw new ActionError("timeout", `the dragon is still alive after ${Math.round(timeoutMs / 1000)} s`, { ...result });
      await sleep(ctx, 50);
    }
  } catch (error) {
    endedBy = error instanceof Error ? error.message : String(error);
    throw error;
  } finally {
    closeSitting(endedBy, result.dragonHealth);
    endWait();
    ctx.activity.fighting = false;
    ctx.activity.portalFight = false;
    ctx.activity.atDragonHead = 0;
    ctx.activity.breathSprintUntil = 0;
    stopNavigation(bot);
    bot.pathfinder.setMovements(usual);
  }
}

