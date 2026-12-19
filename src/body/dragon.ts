import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { SITTING_HARM_ACROSS, TIP_CLEAR, touchesAcross } from "./sittingHarm";

/**
 * The ender dragon, as measured on our server (stage 3 probe):
 * - Its parts are entities of their own on the server, numbered after it: the head is id + 1, the
 *   neck id + 2, the body id + 3. A hit on the head counts in full (an iron sword: 6), one on the
 *   neck or the dragon itself as on its body, a quarter and one (2.5).
 * - Sitting on the exit portal it takes no arrows at all (one shot did 0), but a sword on its head.
 * - The client knows only the dragon itself, not its parts. The head sits 6.5 blocks from it along
 *   its heading and a block lower while it sits: position + (sin θ · 6.5, -1, -cos θ · 6.5) with θ
 *   the server's own yaw of it, which is π minus mineflayer's yaw. A hit aimed there from 3.2 blocks off
 *   was taken.
 */
export const DRAGON_HEAD_PART = 1;

export function isDragon(entity: Entity | undefined | null): boolean {
  return entity?.name === "ender_dragon";
}

/**
 * What the dragon cannot break. It removes every block in its body's way that is not dragon-immune
 * (no drops): measured on the server, a dragon summoned inside a cube took 390 of 936 cobblestone
 * in 4 s and none of 819 end stone or 270 obsidian, three times alike. In g1 4e's first round three
 * of five deaths followed a cobblestone tower or bridge gone under the bot (stranded high up, or
 * fallen; in one of them the trace shows only the block gone, not the dragon). End stone is
 * what the island is made of and digs in half a second with a diamond pickaxe; obsidian takes 9.4
 * s a block to dig back down, so it is not built with.
 */
export const DRAGON_PROOF_BLOCKS = ["end_stone"];

/**
 * An end crystal drops nothing: what lies about after one is shot is what its explosion blew off,
 * the bars of its cage, on top of its pillar. A walk to pick that up is a walk onto the pillar
 * (g1 4e: from 28 blocks off along the bot's own bridge at 82, after which the model dug down
 * into the pillar's obsidian and a fireball's cloud killed the bot in the shaft).
 */
export function leavesNoDrops(entity: { name?: string } | undefined | null): boolean {
  return entity?.name === "end_crystal";
}

/** Where the dragon's head is now, estimated from its position and heading. */
export function dragonHead(entity: Entity): Vec3 {
  const theta = Math.PI - entity.yaw;
  return entity.position.offset(Math.sin(theta) * 6.5, -1, -Math.cos(theta) * 6.5);
}

/** The exit portal's pillar is at (0, 0) of the End; a perched dragon sits on it, 4 or so above the rim. */
const PERCH_RADIUS = 6;
/** 21g: on mcagent-eval's island; elsewhere moved with the island's perch (islandY). */
const PERCH_MAX_Y = 76;

/** Where it sits on the portal, while it lands or takes off: the lowest it sat at (68.9 to 69.8 measured), over the portal's middle. */
export const PERCH_Y = 68.9;

/**
 * 21g (docs/phases/21g.md): the End fight's heights from the exit portal of the island the bot is on, not from the one
 * island every win before z21a fought on (the seed mcagent-eval: its pillar's top at 68, where every height below was
 * measured). The owner's word (2026-12-06): the End fight works in any world of a random seed, nothing set to one world.
 * `on` off (ISLAND_HEIGHTS=off): the line's heights, mcagent-eval's, on every island.
 */
export const islandKnobs = {
  on: (process.env.ISLAND_HEIGHTS ?? "on").trim().toLowerCase() !== "off"
};

/** How high over the top block of the exit portal's pillar the dragon sits: PERCH_Y over mcagent-eval's top at 68. */
const PERCH_OVER_TOP = PERCH_Y - 68;
/** The column at (0, 0) is read down from here to PERCH_LOWEST. */
const PERCH_HIGHEST = 100;
const PERCH_LOWEST = 30;
/** The pillar does not change in a fight: read at most every this long. */
const PERCH_READ_MS = 5000;
const perchCache = new WeakMap<Bot, { at: number; y: number }>();

/**
 * 21g: where the dragon sits on the exit portal of this island. The game lands it on the top of the column at (0, 0) (its
 * motion-blocking height there: the bedrock pillar's top), so PERCH_OVER_TOP over the highest block there with a
 * collision box. z21a (2026-12-06, the first win in a world of a random seed) had its pillar's top at 65, three lower than
 * the 68 of mcagent-eval, where every earlier win fought and PERCH_Y was measured: the dragon sat at 65.8 to 66.7, and the
 * landing reach and the portal fight's waiting stand reckoned from 68.9 put the stand 9 out at feet 62 and 63 inside its
 * reach (out_of_dragon_reach 15 times, its wings 26 hits of 1.6 as it landed and took off, no sitting fought to its end in
 * 55 minutes).
 * When the column is not loaded (the bot more than the view distance from the portal, where no reach of the dragon on the
 * portal and no stand round it matters) the last perch this bot read is kept; PERCH_Y only before the first read, with
 * the knob off, and out of the End.
 */
export function perchY(bot: Bot | null | undefined): number {
  if (!islandKnobs.on || !bot || normalizeDimension(bot.game?.dimension) !== "the_end") return PERCH_Y;
  const now = Date.now();
  const cached = perchCache.get(bot);
  if (cached && now - cached.at < PERCH_READ_MS) return cached.y;
  const top = pillarTop((y) => bot.blockAt?.(new Vec3(0, y, 0)) ?? null);
  const y = top === null ? (cached?.y ?? PERCH_Y) : top + PERCH_OVER_TOP;
  perchCache.set(bot, { at: now, y });
  return y;
}

/** 21g: the highest block with a collision box in the column at (0, 0), PERCH_HIGHEST down to PERCH_LOWEST; null when a block on the way is not loaded or there is none. */
export function pillarTop(blockAt: (y: number) => { boundingBox: string } | null): number | null {
  for (let y = PERCH_HIGHEST; y >= PERCH_LOWEST; y--) {
    const block = blockAt(y);
    if (!block) return null;
    if (block.boundingBox === "block") return y;
  }
  return null;
}

/**
 * 21g: a height measured on mcagent-eval's island (`lineY`), on this island: moved by as much as its perch is from PERCH_Y.
 * The line's number itself with the knob off.
 */
export function islandY(bot: Bot | null | undefined, lineY: number): number {
  return lineY + perchY(bot) - PERCH_Y;
}

/**
 * The dragon's phase, as the game sends it to every client (its entity data "phase"): 0 circling,
 * 1 strafing a player, 2 flying in to land, 3 landing, 4 taking off, 5 sitting and breathing, 6
 * sitting and looking about, 7 sitting and roaring, 8 charging a player, 9 dying, 10 hovering.
 * Null when the client has none.
 */
export function dragonPhase(bot: Bot, entity: Entity): number | null {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).ender_dragon?.metadataKeys;
  const at = keys ? keys.indexOf("phase") : -1;
  const value = at >= 0 ? (entity.metadata as unknown[] | undefined)?.[at] : undefined;
  return typeof value === "number" ? value : null;
}

/** The phases in which it sits on the portal: arrows do nothing to it then (the game's own "sitting"). */
export const SITTING_PHASES: ReadonlySet<number> = new Set([5, 6, 7]);
/** Landing, sitting and taking off: it is on or right over the portal, and its head, neck and body hurt what they touch. */
export const ON_THE_PORTAL_PHASES: ReadonlySet<number> = new Set([3, 4, 5, 6, 7]);

/**
 * True while the dragon sits on the exit portal, where arrows do nothing and its head can be reached:
 * by the game's own phase. Before 4k this was read from where it was and how fast the client saw it
 * move, and the client's speed stays at the last one the server sent: in 4k's first g2 round it read
 * "not sitting" through whole sittings of 53 s (the model waited for it, or shot arrows that did
 * nothing), and the breath reflex, which keeps out of a sitting dragon's reach, did not know it sat.
 */
export function dragonPerched(bot: Bot, entity: Entity): boolean {
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return false;
  const phase = dragonPhase(bot, entity);
  if (phase !== null) return SITTING_PHASES.has(phase);
  const p = entity.position;
  return Math.hypot(p.x, p.z) <= PERCH_RADIUS && p.y <= islandY(bot, PERCH_MAX_Y) && Math.hypot(entity.velocity?.x ?? 0, entity.velocity?.z ?? 0) < 0.2;
}

/**
 * How far below itself a sitting dragon reaches. Its head and neck, a block below it while it sits,
 * hurt whatever touches them grown by a block (6 on easy, 3.6 through iron armour, twice a second),
 * and its wings throw what is under them, down to 2 below the dragon's own position. Both g2 deaths
 * of 2026-11-13 were that ("slain by Ender Dragon" in hits of 3.6), with the feet at 66 beside a
 * dragon at 68.9: once after the breath reflex had stepped two up from 64, once on the portal's
 * rim at the end of the breath reflex's walk.
 */
const REACHES_DOWN = 2;
const BOT_HEIGHT = 1.8;
/** Sideways the wings' push reaches farthest: 4.5 out from it and 6 each way from there. */
const REACHES_AROUND = 12.5;

/** The highest the bot's feet may be beside a dragon sitting at `dragonY` and stay out of its reach. */
export function highestSafeFeet(dragonY: number): number {
  return dragonY - REACHES_DOWN - BOT_HEIGHT;
}

/**
 * Landing and taking off its head and neck reach a block lower than while it sits (4n, measured with
 * probes beside the portal: sitting in phases 5, 6 and 7 the lowest feet hurt were 66 under a dragon
 * at 69.0, as the rule above says; landing they were 65). The highest the feet may be then, from the
 * height it sits at.
 */
export function highestSafeFeetLanding(perchY: number): number {
  return highestSafeFeet(perchY) - 1;
}

/**
 * Where the feet stand to hit the sitting dragon's head: the highest its reach allows. Standing
 * there the bot's top is 0.2 below the reach (measured safe, 4n). A block lower is out of reach of
 * the head from the stand a block back (4n's server test: 23 samples standing at feet 64 under a
 * dragon at 69.2, none in reach; in reach only at the top of a jump). What hurt at the head was a
 * jump or a step up there, so the pathfinder now stops at the head (combat.ts, dragonFight.ts).
 */
export function headStandFeet(dragonY: number): number {
  return highestSafeFeet(dragonY);
}

/**
 * 22d (docs/phases/22d.md): the sitting dragon's reach across, as the game has it. z22d (line 69573e66) fought 160 minutes
 * after the crystals with one sitting of nine head hits and died in its breath: its island's pillar tops out at 63, the dragon
 * sat at 64.0, the ground round the portal lies flat at 61, and the one rule for landing, sitting and take-off (above, 12.5
 * across) took in every natural stand within 12.5. The reach reflex cut the walk in 30 times while it sat (the bot at feet 61,
 * 11 to 18 out) and took it down into its own pits; the breath reflex's way out refused all ground at 61 within 12.5 and went
 * back through those pits across the cloud's middle (the death, 3 hits in 3 s). Sitting, the game hurts only with its head
 * and neck (sittingHarm.ts): at most 9.46 across at any heading; the 12.5 is its wings' push, which hurts only as it lands
 * and takes off (none of the 28 melee hits of z22d's End came from the sitting dragon 9 or more out). The owner's word
 * (2026-12-07, 22d's questions 1 and 2, the recommendations): the sitting reach of 9.96, and the stand at the head's tip.
 * - `radius` (DRAGON_SITTING_REACH): sitting (phases 5, 6, 7), the reach across is SITTING_REACH_AROUND, 9.96 (9.46 and half
 *   a block), not 12.5. Landing and taking off it stays 12.5 from the portal's middle, the feet no higher than the perch
 *   less 4.8 (dragonReach.ts).
 * - `headTip` (DRAGON_HEAD_TIP): within that, the head's and neck's own boxes decide (sittingHarm.ts touchesAcross: at its
 *   heading now and on its turn to the bot, the bot where the pathfinder takes a cell as reached, CELL_SLACK, or a little
 *   off its own place, PLACE_SLACK), so a stand at the head's tip in front of it (8.7 to 10 out) is out of its reach, as
 *   z22d's one sitting with hits had the bot. The portal fight goes there when no stand under the head is low enough
 *   (dragonFight.ts).
 * Off: the line's 12.5 across.
 */
export const sittingReachKnobs = {
  radius: (process.env.DRAGON_SITTING_REACH ?? "on").trim().toLowerCase() !== "off",
  headTip: (process.env.DRAGON_HEAD_TIP ?? "on").trim().toLowerCase() !== "off"
};
/** 22d (sittingReachKnobs.radius): the sitting dragon's reach across: its head's and neck's hurt at any heading, and half a block. */
export const SITTING_REACH_AROUND = SITTING_HARM_ACROSS + 0.5;
/** 22d (sittingReachKnobs.headTip): a cell's middle is reckoned this much wider each way (the bot where the pathfinder takes it as reached). */
export const CELL_SLACK = TIP_CLEAR;
/**
 * 22d (headTip): the bot's own place this much wider each way (the dragon's heading as the client has it, a tick or two old).
 * A bot where the pathfinder takes a cell clear by CELL_SLACK as reached (0.35 off its middle) is clear by this.
 */
export const PLACE_SLACK = 0.05;
/** 22d (headTip): within this of its middle across, in its reach whatever its boxes (the portal under its body). */
const SITTING_INNER = 3;

/** 22d: the sitting dragon's reach across from its middle, by sittingReachKnobs.radius (the line's 12.5 off). */
export function sittingReachAround(): number {
  return sittingReachKnobs.radius ? SITTING_REACH_AROUND : REACHES_AROUND;
}

/**
 * 22d: a bot with its middle at (x, z) is in the sitting dragon's reach across, its height aside: with headTip, touched by its
 * head or neck (grown for the hurt) at its heading now or on its turn to the bot, `slack` wider each way (CELL_SLACK for a
 * cell's middle, PLACE_SLACK for the bot's own place); else within sittingReachAround of its middle.
 */
export function inSittingReachAcross(dragon: Entity, x: number, z: number, slack = CELL_SLACK): boolean {
  const p = dragon.position;
  const across = Math.hypot(x - p.x, z - p.z);
  // Its neck's box begins 3.0 out; nearer is the exit portal under its body (no stand is sought there), kept in its reach.
  if (sittingReachKnobs.headTip) return across <= SITTING_INNER || touchesAcross(p, dragon.yaw ?? 0, { x, z }, slack);
  return across <= sittingReachAround();
}

/** True when feet at `feet` are out of a sitting dragon's reach: low enough, or far enough to the side (22d: inSittingReachAcross). */
export function outOfDragonReach(dragon: Entity, feet: { x: number; y: number; z: number }): boolean {
  return feet.y <= highestSafeFeet(dragon.position.y) || !inSittingReachAcross(dragon, feet.x, feet.z);
}

/** The sitting dragon within whose reach (sideways) `at` is, if any. */
export function perchedDragonNear(bot: Bot, at: Vec3 = bot.entity.position): Entity | null {
  for (const entity of Object.values(bot.entities)) {
    if (!isDragon(entity) || !entity.position || !dragonPerched(bot, entity)) continue;
    if (Math.hypot(entity.position.x - at.x, entity.position.z - at.z) <= REACHES_AROUND) return entity;
  }
  return null;
}

/**
 * Where to stand to hit a perched dragon's head: below it, a block back towards its body, on the
 * ground. A player hits within 3 of the eyes, so 3 back under the neck (where this stood before
 * 4d, hitting from up to 5, which the server takes but a player cannot) is too far. Sitting, it
 * breathes a cloud of radius 5 centred 2.5 out in front of its head, which reaches here.
 */
export function dragonHeadStand(entity: Entity): Vec3 {
  const head = dragonHead(entity);
  const out = new Vec3(head.x - entity.position.x, 0, head.z - entity.position.z);
  const length = Math.hypot(out.x, out.z) || 1;
  return head.offset(-out.x / length, 0, -out.z / length);
}
