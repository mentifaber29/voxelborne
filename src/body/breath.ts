// The dragon's breath: the clouds it leaves, the way out of them (the out_of_breath reflex), how the
// pathfinder keeps out of them, and when a program's own walk is let take the bot out.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { pickTool } from "./blocks";
import { confirmDig, watchCell } from "./digConfirm";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { outOfDragonReach, perchedDragonNear } from "./dragon";
import { equipUnlocked } from "./items";
import { roundPos, runGoal, stopNavigation } from "./nav";
import { canDrop, findDrops, takeDrop, type Drop } from "./drops";
import { outOfFreshCloud } from "./fireball";
import { pillarBlockCarried, standingCell, stepDownOrWhy, stepUpOrWhy } from "./pillar";
import { mayStandAt } from "./climbRule";
import { reactionGround } from "./reacting";

/**
 * A breath cloud as the bot sees it. The dragon's fireball leaves one of radius 3 that grows to 7
 * over its 30 s (the game's dragon fireball: radius 3, duration 600 ticks, (7 - 3) / 600 a tick);
 * the breath it gives sitting on the portal is radius 5 and does not grow. It hurts through any
 * armour: in g1 the bot lost 32 health in 8 hits within 12 s. Its radius is metadata 8; how fast it
 * grows the client does not get, so it is watched.
 */
export interface BreathCloud {
  id: number;
  position: Vec3;
  radius: number;
  /** Blocks a second its radius grows. */
  growth: number;
}

const MAX_RADIUS = 7;
const FIREBALL_GROWTH = 4 / 30;
/** The bot's box is 1.8 high from its feet; the cloud's is half a block high from its y. */
const BODY_HEIGHT = 1.8;
const CLOUD_HEIGHT = 0.5;

/**
 * 21g2 (docs/phases/21g2.md): `firstRadius`: a cloud's growth is measured from the first radius the server sent for it, not
 * from the 3 taken for it while the client had its entity and not yet its data (a spawn and its data are two packets). The
 * sitting dragon's breath (radius 5, it does not grow) was read as one growing from 3 to 5 in its first look: about 1.5 a
 * second, its radius taken at 7 for 2 s on, so the portal fight's way out of every breath was made twice, the second 1 to 2
 * blocks farther out (the drill on z21a's island, base1: 8 of 8 breaths), and every stand within 8 of its middle counted in
 * it. With it, the sitting dragon's goal takes the bot standing in a cloud out of it first (dragonFight.ts sittingDragonGoal):
 * the stands by the head no longer all read as in it. Off: the line's (21g's).
 *
 * 22d2 (docs/phases/22d2.md; 22d's open points 5 and 6, the walks into a fireball's cloud), each off the line:
 * - `noDeeper` (BREATH_NO_DEEPER): the room's grace is for a bot in the cloud. A bot within a cloud's room (nearCloud: its
 *   reach 2 s on and CLOUD_STEP_MARGIN) but out of its reach now (inCloud) steps nowhere in that reach nearer its middle than
 *   its feet are (deeperIn): there as forbidden as for a bot far off. The room's other cells cost BREATH_STEP_COST as before,
 *   and a bot in the cloud walks out of it as before. In the line a bot at a cloud's edge planned on through it at 20 a step:
 *   22d's drill, eval line run 4 at 282.7 s (6.65 from the middle of a cloud of radius 6.1 when its walk to the waiting spot
 *   began; the way over the fight's own blocks at 62 came down into it 5.1 from its middle, a hurt of 4), and z22d line run 4
 *   at 576 s (after a dodge 4.1 from where the fireball burst, in the room of its fresh cloud of radius 3; the walk back to
 *   the waiting spot, 0.8 from its middle, went on in: 3 hurts of 4, 16 to 8).
 * - `stepDown` (BREATH_STEP_DOWN): a diagonal step down (mineflayer-pathfinder's getMoveDiagonal weighs the cells at the
 *   start's height, not the one a block lower it lands in) and a dig down (getMoveDown: the column under the dug block) land
 *   out of every cloud the bot is not in, as a jump or a drop does (flightThroughCloud). 22d's drill: eval F run 4 at 414.3 s
 *   (from feet 64 a block over a cloud's middle, a diagonal step down into it: 2 hurts of 4) and z21a line run 1 at 399.3 s
 *   and 447.1 s (the gather reflex's walks to an item in a cloud: from 63 to 62 and from 64 to 63, diagonally, 4 each).
 */
export const breathKnobs = {
  firstRadius: (process.env.BREATH_FIRST_RADIUS ?? "on").trim().toLowerCase() !== "off",
  noDeeper: (process.env.BREATH_NO_DEEPER ?? "on").trim().toLowerCase() !== "off",
  stepDown: (process.env.BREATH_STEP_DOWN ?? "on").trim().toLowerCase() !== "off",
  /**
   * old4 (docs/phases/old4.md; BREATH_CLIMB_CONFIRM=off: the line): the climb's dig of what is over the head waits for the
   * server's word on its cell before the block for the step goes into the hand (digConfirm.ts confirmDig, 17k's for a walk's
   * digs: the hand kept till then; no word: the block put back and dug once more). survival.itest's pocket under end stone,
   * since 10n (the bot takes the cloud's knockback, 2026-11-25): the cloud's hit lifted the bot as the dig of the end stone
   * over its head ended, the server had the dig short of its 70 % and kept it to finish by itself with whatever the hand held,
   * the end stone for the step by then (some 15 s by hand); the client held air there, each jump went into the server's
   * block and was moved back (6 or 7 times a try, three tries), and the bot died in the cloud: 10 of 32 runs of the line,
   * none of 26 with the knob on.
   */
  climbConfirm: (process.env.BREATH_CLIMB_CONFIRM ?? "on").trim().toLowerCase() !== "off"
};

/** When the bot first saw each cloud (`t`), the radius its growth is measured from and since when (`radius`, `at`), and whether that radius is the server's (`sent`). */
const firstSeen = new WeakMap<Bot, Map<number, { t: number; radius: number; at: number; sent: boolean }>>();

/**
 * Clouds the client still lists after a respawn: mineflayer clears its entities only at login, so
 * after a death in the End its clouds stay listed, at the End's coordinates, in the overworld; and
 * right after the respawn the bot's position is still the death's. The breath reflex then took
 * the bot for standing in one and dug and walked at the overworld's spawn: in 4i's round 1 run 3 it
 * fell 27 blocks there five times in 15 s ("fell from a high place"), and in 4g's regression once.
 * Every cloud listed at a respawn is stale, and for a moment after it none counts.
 */
const respawnGuard = new WeakMap<Bot, { stale: Set<number>; quietUntil: number }>();
const RESPAWN_QUIET_MS = 1500;

function guardOf(bot: Bot): { stale: Set<number>; quietUntil: number } {
  let guard = respawnGuard.get(bot);
  if (!guard) {
    const g = { stale: new Set<number>(), quietUntil: 0 };
    guard = g;
    respawnGuard.set(bot, g);
    bot.on("respawn", () => {
      for (const e of Object.values(bot.entities)) if (e.name === "area_effect_cloud") g.stale.add(e.id);
      g.quietUntil = Date.now() + RESPAWN_QUIET_MS;
    });
  }
  return guard;
}

/** The breath clouds about, with how fast each grows: measured once one has been seen a second, else a fireball's. */
export function breathClouds(bot: Bot): BreathCloud[] {
  const now = Date.now();
  const guard = guardOf(bot);
  if (now < guard.quietUntil) return [];
  let seen = firstSeen.get(bot);
  if (!seen) {
    seen = new Map();
    firstSeen.set(bot, seen);
  }
  const clouds: BreathCloud[] = [];
  const present = new Set<number>();
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "area_effect_cloud" || !e.position || guard.stale.has(e.id)) continue;
    const raw = (e.metadata as unknown[] | undefined)?.[8];
    const sent = typeof raw === "number";
    const radius = sent ? raw : 3;
    present.add(e.id);
    let first = seen.get(e.id);
    if (!first) {
      first = { t: now, radius, at: now, sent };
      seen.set(e.id, first);
    } else if (breathKnobs.firstRadius && !first.sent && sent) {
      // 21g2: its data come now: the growth from here (its age, cloudAgeMs, stays from when it was first seen).
      first.radius = radius;
      first.at = now;
      first.sent = true;
    }
    const age = (now - first.at) / 1000;
    const growth = age >= 1 ? Math.max(0, (radius - first.radius) / age) : radius >= 2.5 && radius < MAX_RADIUS ? FIREBALL_GROWTH : 0;
    clouds.push({ id: e.id, position: e.position, radius, growth });
  }
  for (const id of seen.keys()) if (!present.has(id)) seen.delete(id);
  return clouds;
}

/** How long ago the bot first saw the cloud, in ms (null: not seen yet). */
export function cloudAgeMs(bot: Bot, id: number): number | null {
  const first = firstSeen.get(bot)?.get(id);
  return first ? Date.now() - first.t : null;
}

/** A cloud this young has not hurt yet: it first hurts a second after the burst (measured, 4p). */
export const FRESH_CLOUD_MS = 1000;

/** The cloud's radius `seconds` from now. */
export function radiusIn(cloud: BreathCloud, seconds: number): number {
  return cloud.growth > 0 ? Math.min(MAX_RADIUS, cloud.radius + cloud.growth * seconds) : cloud.radius;
}

/**
 * True when a bot with its feet at `p` is in the cloud's reach within `seconds`: the game hurts a
 * living thing whose middle is within the radius (across) and whose box meets the cloud's flat box
 * (up and down), so feet from 1.8 below the cloud's y to 0.5 above it. Before 4f this counted 1.9
 * below to 0.6 above: a cloud 0.58 under the feet, inside the block the bot stood on, set the reflex
 * off 94 times in one run (g1 4e round 2 run 4), with no harm done.
 */
export function inCloud(cloud: BreathCloud, p: Vec3Like, seconds = 0.5): boolean {
  const dy = p.y - cloud.position.y;
  if (dy <= -BODY_HEIGHT - 0.05 || dy >= CLOUD_HEIGHT + 0.05) return false;
  return Math.hypot(p.x - cloud.position.x, p.z - cloud.position.z) <= radiusIn(cloud, seconds) + 0.3;
}

/** How long the bot is reckoned to stay where it goes: a cell to go to is clear of the radius the cloud will have by then. */
export const STAY_SECONDS = 15;

/** A cloud this far below or above a cell is not where the fire lands on it: across from it or not. */
const AWAY_ABOVE_BELOW = 4;

/** A drop off a perch lands out of every cloud's reach for this long: the fall and a walk's start. */
export const LANDING_CLEAR_SECONDS = 5;

/** Room kept between the bot's box and the cloud's, below it and above it. */
const ROOM_BELOW = 0.15;
const ROOM_ABOVE = 0.25;

/**
 * True when the cell (feet at its floor) is out of the cloud with room: under its box or over it
 * (two blocks under a cloud at the feet, or one over it), or out of the radius it will have by
 * then, by a block.
 */
export function clearOf(cloud: BreathCloud, cell: Vec3Like, seconds = STAY_SECONDS): boolean {
  const dy = cell.y - cloud.position.y;
  if (dy <= -BODY_HEIGHT - ROOM_BELOW || dy >= CLOUD_HEIGHT + ROOM_ABOVE) return true;
  return Math.hypot(cell.x + 0.5 - cloud.position.x, cell.z + 0.5 - cloud.position.z) > radiusIn(cloud, seconds) + 1;
}

/** Blocks to go from the cell until it is clear of the cloud: across, up or down, whichever is least. */
export function exitDistance(cloud: BreathCloud, cell: Vec3Like): number {
  if (clearOf(cloud, cell)) return 0;
  const across = radiusIn(cloud, STAY_SECONDS) + 1 - Math.hypot(cell.x + 0.5 - cloud.position.x, cell.z + 0.5 - cloud.position.z);
  const up = cloud.position.y + CLOUD_HEIGHT + ROOM_ABOVE - cell.y;
  const down = cell.y - (cloud.position.y - BODY_HEIGHT - ROOM_BELOW);
  return Math.max(0, Math.min(across, up, down));
}

/** The cloud the bot stands in, if any. */
export function breathCloudAround(bot: Bot): BreathCloud | null {
  return breathClouds(bot).find((c) => inCloud(c, bot.entity.position)) ?? null;
}

// ---- The pathfinder keeps out of the clouds (g1 4e round 2 run 4: a goTo led back down through one, a hit each time, until dead).

/** Per step in the cloud the bot stands in: its way out is the shortest. */
export const BREATH_STEP_COST = 20;
/**
 * A step into a cloud the bot is not in: never, as into fire (4p; nav.ts's FORBIDDEN, over the
 * pathfinder's cut-off). Before 4p it cost 20, and a goTo went through a lingering cloud where the
 * way round was long or there was none: p2-g2 walked back into one at the fight's waiting spot, p3-g2
 * stepped down into one on the arrival platform (3 hits each).
 */
export const BREATH_FORBIDDEN = 1000;
/** A cloud's reach 2 s ahead (it grows) and the body's half width ... */
const CLOUD_AHEAD_SECONDS = 2;
/**
 * ... and this much more: the bot walks between cells' middles and cuts their corners (p6-g2: a
 * path planned round a cloud by its cells' middles took the bot 0.7 inside its reach).
 */
const CLOUD_STEP_MARGIN = 0.7;
const CLOUDS_FRESH_MS = 200;

/** True when a step to `p` (a position, its middle) comes within the cloud's reach with room: its radius 2 s ahead, the body's half width and the margin; its height as inCloud's. */
function nearCloud(cloud: BreathCloud, p: Vec3Like): boolean {
  const dy = p.y - cloud.position.y;
  if (dy <= -BODY_HEIGHT - 0.05 || dy >= CLOUD_HEIGHT + 0.05) return false;
  return Math.hypot(p.x - cloud.position.x, p.z - cloud.position.z) <= radiusIn(cloud, CLOUD_AHEAD_SECONDS) + 0.3 + CLOUD_STEP_MARGIN;
}

/**
 * 22d2 (breathKnobs.noDeeper): a step to `p` (a cell's middle, its feet' height) from feet out of the cloud now, into its reach
 * 2 s on and nearer its middle across than the feet are. Pure.
 */
export function deeperIn(cloud: BreathCloud, p: Vec3Like, feet: Vec3Like): boolean {
  if (inCloud(cloud, feet) || !inCloud(cloud, p, CLOUD_AHEAD_SECONDS)) return false;
  return Math.hypot(p.x - cloud.position.x, p.z - cloud.position.z) < Math.hypot(feet.x - cloud.position.x, feet.z - cloud.position.z);
}

/**
 * 25c (drops.ts dropKnobs.acrossNoDeeper): a step across a top from the cell `from` to the cell `to` (block positions, the
 * feet's) into a cloud's room (nearCloud: its reach 2 s on and the margin, as the pathfinder weighs a step) from out of it,
 * or within it nearer its middle across: what the pathfinder never takes (cloudStepCost's BREATH_FORBIDDEN, 22d2's
 * deeperIn), measured from the cell walked from rather than the feet. Pure.
 */
export function stepDeeperIn(clouds: BreathCloud[], from: Vec3Like, to: Vec3Like): boolean {
  const a = { x: from.x + 0.5, y: from.y, z: from.z + 0.5 };
  const b = { x: to.x + 0.5, y: to.y, z: to.z + 0.5 };
  const across = (p: Vec3Like, c: BreathCloud): number => Math.hypot(p.x - c.position.x, p.z - c.position.z);
  return clouds.some((c) => nearCloud(c, b) && (!nearCloud(c, a) || across(b, c) < across(a, c)));
}

/**
 * The cost of a step to the cell (a block position) with these clouds about and the bot's feet at
 * `feet`: never into a cloud's reach with room, unless the bot is within that room now (then each
 * step there costs BREATH_STEP_COST, so the way out is the shortest). 22d2 (breathKnobs.noDeeper):
 * from the room out of the cloud itself, never deeper into its reach (deeperIn).
 */
export function cloudStepCost(clouds: BreathCloud[], cell: Vec3Like, feet: Vec3Like): number {
  const p = { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 };
  let cost = 0;
  for (const c of clouds) {
    if (!nearCloud(c, p)) continue;
    if (!nearCloud(c, feet)) return BREATH_FORBIDDEN;
    if (breathKnobs.noDeeper && deeperIn(c, p, feet)) return BREATH_FORBIDDEN;
    cost = BREATH_STEP_COST;
  }
  return cost;
}

/**
 * True when a jump or a drop from `from` to `to` (block positions) goes through a cloud the bot is
 * not in: the cells it flies over at the start's height and a block under, then down the landing's
 * column to the landing. 22d2 (breathKnobs.stepDown): also a diagonal step down and a dig down
 * (stepDownIntoCloud).
 */
export function flightThroughCloud(clouds: BreathCloud[], from: Vec3Like, to: Vec3Like, feet: Vec3Like): boolean {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z));
  const cells: Vec3Like[] = [];
  for (let d = 1; d <= steps; d++) {
    const x = from.x + Math.round(((to.x - from.x) * d) / steps);
    const z = from.z + Math.round(((to.z - from.z) * d) / steps);
    cells.push({ x, y: from.y, z }, { x, y: from.y - 1, z });
  }
  for (let y = from.y - 1; y >= to.y; y--) cells.push({ x: to.x, y, z: to.z });
  return cells.some((c) => cloudStepCost(clouds, c, feet) >= BREATH_FORBIDDEN);
}

/**
 * 22d2 (breathKnobs.stepDown): a move of the pathfinder from `from` to a lower `to` (a diagonal step down, a dig down) that lands
 * in, or falls through, a cloud the bot is not in (flightThroughCloud's cells). A move on the level or up: false. Pure.
 */
export function stepDownIntoCloud(clouds: BreathCloud[], from: Vec3Like, to: Vec3Like, feet: Vec3Like): boolean {
  return to.y < from.y && flightThroughCloud(clouds, from, to, feet);
}

/**
 * The pathfinder keeps out of the clouds: a step into one the bot is not in is never made, as into
 * fire, so a goTo goes round a cloud, or over it, or (no way round) waits it out (nav.ts's goTo); in
 * the one the bot stands in each step costs BREATH_STEP_COST, so it walks out the shortest way. The
 * clouds are read afresh every 200 ms (they come, grow and go), and a path planned before a cloud
 * came or grew onto it is planned again. Called once per bot, after its navigation is set up.
 */
export function avoidBreathInPaths(bot: Bot): void {
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasStep?: Array<(block: { position?: Vec3 }) => number> } | undefined;
  if (!movements?.exclusionAreasStep) return;
  // The clouds read afresh every 200 ms; the bot's feet each time (p7-g2: feet read 200 ms before,
  // in a cloud the breath reflex was taking the bot out of, let the next goTo plan back through it).
  let cached: { at: number; clouds: BreathCloud[] } = { at: 0, clouds: [] };
  movements.exclusionAreasStep.push((block) => {
    if (!block.position || !bot.entity) return 0;
    if (Date.now() - cached.at > CLOUDS_FRESH_MS) cached = { at: Date.now(), clouds: breathClouds(bot) };
    if (cached.clouds.length === 0) return 0;
    return cloudStepCost(cached.clouds, block.position, bot.entity.position);
  });
  // A jump or a drop flies through cells the pathfinder does not weigh (only where it lands, and
  // not even that for a drop): one through a cloud the bot is not in is not made (4p, p5-g2: a jump
  // down from the portal's rim over a cloud lying on it, a hit in the air). As nav.ts does for lava.
  type Node = { x: number; y: number; z: number };
  const flights = movements as unknown as Record<"getMoveParkourForward" | "getMoveDropDown", (node: Node, dir: Node, neighbors: Node[]) => void>;
  for (const name of ["getMoveParkourForward", "getMoveDropDown"] as const) {
    const move = flights[name];
    if (!move) continue;
    // Not bound: a copy of these movements (the fight's at the dragon's head) plans with its own rules.
    flights[name] = function (this: unknown, node, dir, neighbors) {
      const before = neighbors.length;
      move.call(this, node, dir, neighbors);
      if (neighbors.length === before || !bot.entity) return;
      if (Date.now() - cached.at > CLOUDS_FRESH_MS) cached = { at: Date.now(), clouds: breathClouds(bot) };
      if (cached.clouds.length === 0) return;
      for (let i = neighbors.length - 1; i >= before; i--) {
        if (flightThroughCloud(cached.clouds, node, neighbors[i], bot.entity.position)) neighbors.splice(i, 1);
      }
    };
  }
  // 22d2 (breathKnobs.stepDown): a diagonal step down lands a block under the cells the pathfinder weighs, and a dig down falls
  // through the column under the dug block: neither into a cloud the bot is not in (eval F run 4, z21a line run 1's gathering).
  const downs = movements as unknown as { getMoveDiagonal?: (node: Node, dir: Node, neighbors: Node[]) => void; getMoveDown?: (node: Node, neighbors: Node[]) => void };
  const keepDownsOut = (node: Node, neighbors: Node[], before: number): void => {
    if (!breathKnobs.stepDown || neighbors.length === before || !bot.entity) return;
    if (Date.now() - cached.at > CLOUDS_FRESH_MS) cached = { at: Date.now(), clouds: breathClouds(bot) };
    if (cached.clouds.length === 0) return;
    for (let i = neighbors.length - 1; i >= before; i--) {
      if (stepDownIntoCloud(cached.clouds, node, neighbors[i], bot.entity.position)) neighbors.splice(i, 1);
    }
  };
  const diagonal = downs.getMoveDiagonal;
  if (diagonal) {
    downs.getMoveDiagonal = function (this: unknown, node, dir, neighbors) {
      const before = neighbors.length;
      diagonal.call(this, node, dir, neighbors);
      keepDownsOut(node, neighbors, before);
    };
  }
  const digDown = downs.getMoveDown;
  if (digDown) {
    downs.getMoveDown = function (this: unknown, node, neighbors) {
      const before = neighbors.length;
      digDown.call(this, node, neighbors);
      keepDownsOut(node, neighbors, before);
    };
  }
  // A path planned before a cloud came, or grew, onto it: planned again (the pathfinder plans again
  // only for blocks), by setting its movements anew.
  const replanIfCloudOnPath = (): void => {
    if (!bot.entity || !bot.pathfinder?.isMoving()) return;
    const planned = latestPath.get(bot);
    if (!planned || planned.nodes.length === 0) return;
    const clouds = breathClouds(bot);
    if (clouds.length === 0) return;
    const feet = bot.entity.position;
    if (planned.nodes.some((n) => cloudStepCost(clouds, n, feet) >= BREATH_FORBIDDEN)) bot.pathfinder.setMovements(bot.pathfinder.movements);
  };
  const timer = setInterval(replanIfCloudOnPath, 500);
  // Not what keeps the process alive.
  (timer as unknown as { unref?: () => void }).unref?.();
  bot.on("entitySpawn", (e: { name?: string }) => {
    if (e.name === "area_effect_cloud") setTimeout(replanIfCloudOnPath, 0);
  });
  bot.once("end", () => clearInterval(timer));
}

// ---- A program's walk out of a cloud is let finish (g1 review: every goTo away was cut after 0.1 to 0.9 s by the reflex, for a move that left the bot in the cloud).

type PathNode = { x: number; y: number; z: number };
const latestPath = new WeakMap<Bot, { nodes: Vec3[]; at: number }>();

/** Keeps the path the pathfinder last planned. Called once per bot. */
export function trackPaths(bot: Bot): void {
  const onPath = (result: { path?: PathNode[] }): void => {
    latestPath.set(bot, { nodes: (result.path ?? []).map((n) => new Vec3(n.x, n.y, n.z)), at: Date.now() });
  };
  (bot as unknown as { on(event: string, listener: (result: { path?: PathNode[] }) => void): void }).on("path_update", onPath);
}

/** How many path nodes ahead a way out may lie: about 3 s of walking. */
const LEAVING_WITHIN_NODES = 8;
/** One hit of the cloud: 6 for harming I, about 4 through iron armour; it hits once a second. */
const HIT = 4;

/**
 * When the pathfinder is walking the bot and its path comes out of every cloud within a few
 * blocks, across and on foot: how long to let it walk, in ms. Null when the program's walk is no
 * way out: a path that climbs inside a cloud (a tower up through one hanging over the bot), one
 * that goes nearer the middle of a cloud the bot is in, or one that takes longer than the bot's
 * health lasts in the cloud. In 4f's first round (run 1) a goTo from the arrival platform towered
 * up through a cloud hanging over it; let walk for 5.8 s, the bot died in it.
 */
export function programWalkingOut(bot: Bot): number | null {
  if (!bot.pathfinder?.isMoving()) return null;
  const planned = latestPath.get(bot);
  if (!planned || planned.nodes.length === 0 || Date.now() - planned.at > 20000) return null;
  const clouds = breathClouds(bot);
  const around = clouds.filter((c) => inCloud(c, bot.entity.position));
  if (around.length === 0) return null;
  const here = bot.entity.position;
  const feetY = Math.floor(here.y + 0.05);
  let start = 0;
  for (let i = 1; i < planned.nodes.length; i++) if (planned.nodes[i].distanceTo(here) < planned.nodes[start].distanceTo(here)) start = i;
  const flat = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.z - b.z);
  for (let i = start; i < Math.min(planned.nodes.length, start + LEAVING_WITHIN_NODES); i++) {
    const node = planned.nodes[i];
    const middle = { x: node.x + 0.5, y: node.y, z: node.z + 0.5 };
    const inside = clouds.filter((c) => !clearOf(c, node, 0));
    if (inside.some((c) => flat(middle, c.position) < flat(here, c.position) - 0.75)) return null;
    if (inside.length > 0 && node.y > feetY) return null;
    // Out across, by the radius the cloud will have: over or under one is the reflex's to judge.
    const out = clouds.every((c) => clearOf(c, node, 5) && (flat(middle, c.position) > radiusIn(c, 5) + 1 || Math.abs(node.y - c.position.y) > 3));
    if (out) {
      const ms = 1000 + (i - start + 1) * 400;
      return bot.health > HIT * Math.ceil(ms / 1000) + HIT ? ms : null;
    }
  }
  return null;
}

/**
 * 21g (dragonFight.ts portalFightKnobs.sprintGrace): the portal fight's own sprint out of the sitting dragon's breath, under
 * way until `until`: how long to let it run, in ms, as programWalkingOut lets a program's walk out; null when there is none
 * or the health would not outlast it (the cloud hurts a second after it comes, then once a second).
 */
export function fightSprintingOut(until: number | undefined, health: number, now = Date.now()): number | null {
  if (!until || until <= now) return null;
  const ms = until - now;
  return health > HIT * Math.ceil(ms / 1000) + HIT ? ms : null;
}

/**
 * A cloud hanging over the bot, out of its box but within a jump of its head: what to say about it.
 * Under one, a jump or a step up goes into it (4f round 1 run 1: under a cloud over the arrival
 * platform, every goTo of the model towered up into it).
 */
export function cloudOverhead(bot: Bot): string | null {
  const p = bot.entity.position;
  for (const c of breathClouds(bot)) {
    const above = c.position.y - p.y;
    if (above < BODY_HEIGHT + 0.05 || above > BODY_HEIGHT + 1.3) continue;
    if (Math.hypot(p.x - c.position.x, p.z - c.position.z) > radiusIn(c, 0) + 0.3) continue;
    const left = c.growth > 0 ? Math.max(0, Math.round((MAX_RADIUS - c.radius) / c.growth)) : null;
    return `a cloud hangs ${above.toFixed(1)} above the feet: a jump or a step up here goes into it${left !== null ? ` (it lasts about ${left} s more)` : ""}`;
  }
  return null;
}

// ---- The way out (the out_of_breath reflex).

/** Longest dig the way out makes through a block: obsidian (9.4 s with a diamond pickaxe) is no way out. */
export const BREATH_DIG_MS = 2500;
const WALK_STEPS = 20;
const WALK_MS_PER_STEP = 350;
const WALK_START_MS = 500;
const STEP_UP_MS = 750;
const STEP_DOWN_MS = 350;
/** The pathfinder's way out when no plain one is there: digging and building as it must. */
const PATHFINDER_ESCAPE_MS = 7000;

class GoalOutOfBreath extends goals.Goal {
  constructor(
    private readonly clouds: BreathCloud[],
    private readonly allowed: (cell: Vec3) => boolean
  ) {
    super();
  }

  heuristic(node: PathNode): number {
    return Math.max(0, ...this.clouds.map((c) => exitDistance(c, node)));
  }

  isEnd(node: PathNode): boolean {
    return this.clouds.every((c) => clearOf(c, node)) && this.allowed(new Vec3(node.x, node.y, node.z));
  }
}

const BURNING = new Set(["fire", "soul_fire", "lava"]);

/**
 * Out of the breath, by the way that takes least time and ends clear of every cloud, reckoned with
 * the radius each will have by then: a walk over walkable ground (through the cloud if that is the
 * way), one to three blocks up by jump and place (digging out what is over the head when it digs
 * fast), or one to four down dug under the feet (each with a floor under it). When none of those
 * ends clear, the pathfinder looks for a way out, digging and building as it must. Staying is what
 * always kills: the reflex stays only when there is no way at all, and says why each was refused.
 * Before 4f it tried a walk, one or two up and two down, each only from where it stood, and took a
 * step that left it in the cloud as a way out: in the review's runs it stayed or stepped up and down
 * in a pocket and a pit until dead (`R373` runs 1 and 3, `R381` run 6).
 */
export async function leaveBreath(ctx: ActionContext, replanned = false): Promise<string> {
  const { bot } = ctx;
  // A dig under the feet still going (a program's, cut short) or a fall from one: stop it, and wait
  // for the ground (in g1 4e a "stayed" was decided in the fall after a dig).
  if ((bot as Bot & { targetDigBlock?: unknown }).targetDigBlock) bot.stopDigging();
  // A fresh cloud at the bot (a fireball burst by it a moment ago) hurts first a second after the
  // burst: out of it at once by the shortest way, straight out from its middle, no search first
  // (4p: every g2 hit in 4o's and 4o2's runs was that first harm, the reflex out just after it).
  // On level open ground only; then on as before to a place out of the radius the cloud will have
  // while the bot stays (a fresh cloud grows: out of its first reach is not out of it for long).
  let first: string | null = null;
  if (!replanned) {
    const fresh = breathClouds(bot).find((c) => inCloud(c, bot.entity.position) && (cloudAgeMs(bot, c.id) ?? Infinity) < FRESH_CLOUD_MS);
    if (fresh) {
      first = await outOfFreshCloud(ctx, fresh, cloudAgeMs(bot, fresh.id));
      const here = standingCell(bot) ?? bot.entity.position.floored();
      if (first && breathClouds(bot).every((c) => clearOf(c, here))) return first;
    }
  }
  if (first) return `${first}; then ${await leaveBreathFurther(ctx, replanned)}`;
  return leaveBreathFurther(ctx, replanned);
}

/** The breath reflex's walks found (breathWalks). */
export interface BreathWalks {
  walkTo: Vec3 | null;
  walkSteps: number;
  awayTo: Vec3 | null;
  awaySteps: number;
  /** The cells the search went by from the feet to `to`, the feet left out. */
  route: (to: Vec3) => Vec3[];
}

/**
 * The breath reflex's walk over walkable ground (4e to 4k; leaveBreathFurther's, apart for the tests since 22d): each step
 * a block up or down from the last at most, never through the sitting dragon's reach (`outOfReach`), breadth first up to
 * WALK_STEPS: the nearest cell clear of the clouds (`clear`), and the nearest one away from them (`away`).
 */
export function breathWalks(bot: Bot, feet: Vec3, clear: (cell: Vec3) => boolean, away: (cell: Vec3) => boolean, outOfReach: (cell: Vec3) => boolean, open: (p: Vec3) => boolean, solid: (p: Vec3) => boolean): BreathWalks {
  const standable = (cell: Vec3): boolean => open(cell) && open(cell.offset(0, 1, 0)) && solid(cell.offset(0, -1, 0)) && bot.blockAt(cell.offset(0, -1, 0))?.name !== "iron_bars";
  // The nearest cell clear of the clouds, and the nearest one away from them.
  let walkTo: Vec3 | null = null;
  let walkSteps = 0;
  let awayTo: Vec3 | null = null;
  let awaySteps = 0;
  // Where each cell was reached from: the walk follows the cells the search went by.
  const cameFrom = new Map<string, Vec3>();
  {
    const seen = new Set<string>([feet.toString()]);
    let frontier = [feet];
    for (let step = 1; step <= WALK_STEPS && !awayTo && frontier.length > 0; step++) {
      const next: Vec3[] = [];
      for (const cell of frontier) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          for (const dy of [0, 1, -1]) {
            const n = cell.offset(dx, dy, dz);
            // Not through the sitting dragon's reach either, only out of it at the end (4k's last g2
            // round: a walk away went over end stone at 66 beside the sitting dragon, and its head
            // and neck killed the bot on the way).
            if (seen.has(n.toString()) || !standable(n) || !outOfReach(n)) continue;
            // A step up is a jump: room over the head where it starts.
            if (dy === 1 && !open(cell.offset(0, 2, 0))) continue;
            seen.add(n.toString());
            cameFrom.set(n.toString(), cell);
            if (!walkTo && clear(n) && outOfReach(n)) {
              walkTo = n;
              walkSteps = step;
            }
            if (!awayTo && away(n) && clear(n) && outOfReach(n)) {
              awayTo = n;
              awaySteps = step;
              break;
            }
            next.push(n);
            break;
          }
          if (awayTo) break;
        }
        if (awayTo) break;
      }
      frontier = next;
    }
  }
  const route = (to: Vec3): Vec3[] => {
    const cells: Vec3[] = [];
    for (let c: Vec3 | undefined = to; c && !c.equals(feet); c = cameFrom.get(c.toString())) cells.unshift(c);
    return cells;
  };
  return { walkTo, walkSteps, awayTo, awaySteps, route };
}

/** The breath reflex's way out by its search (4e to 4k): walks, a block up or down, a dig, a drop. */
async function leaveBreathFurther(ctx: ActionContext, replanned: boolean): Promise<string> {
  const { bot } = ctx;
  await waitFor(ctx, () => bot.entity.onGround, 1500, 25);
  const clouds = breathClouds(bot);
  const feet = standingCell(bot) ?? bot.entity.position.floored();
  const clear = (cell: Vec3): boolean => clouds.every((c) => clearOf(c, cell));
  // Away from where the fire lands (4j): across, out of the radius every cloud will have, not above
  // or under one. The dragon fires at the bot again where it stands: in 4i's six breath deaths the
  // reflex stepped it one up out of a cloud, onto or into the next one, or beside the old one where
  // the next program walked back into it.
  // A cloud 4 or more below or above the cell is not where the fire lands on it (4k, from the 4j
  // review: a cloud on the ground under a bridge kept the bridge from counting as away).
  const away = (cell: Vec3): boolean => clouds.every((c) => Math.abs(cell.y - c.position.y) >= AWAY_ABOVE_BELOW || Math.hypot(cell.x + 0.5 - c.position.x, cell.z + 0.5 - c.position.z) > radiusIn(c, STAY_SECONDS) + 1);
  const dragon = perchedDragonNear(bot);
  const outOfReach = (cell: Vec3): boolean => !dragon || outOfDragonReach(dragon, cell.offset(0.5, 0, 0.5));
  const solid = (p: Vec3): boolean => bot.blockAt(p)?.boundingBox === "block";
  const open = (p: Vec3): boolean => {
    const b = bot.blockAt(p);
    return b !== null && b.boundingBox === "empty" && !BURNING.has(b.name);
  };
  /** Ms to dig the block with the best tool carried (0 for an open cell), or null when it cannot be dug fast. */
  const digMs = (p: Vec3): number | null => {
    const block = bot.blockAt(p);
    if (!block || block.boundingBox !== "block") return 0;
    if (block.hardness === null || block.hardness < 0) return null;
    const ms = digTimeWithBest(bot, block);
    return ms <= BREATH_DIG_MS ? ms : null;
  };

  type Way = { name: string; ms: number; away?: boolean; go: () => Promise<string | null> };
  const ways: Way[] = [];
  const refused: string[] = [];

  // A walk over walkable ground (breathWalks): the nearest cell clear of the clouds, and the nearest one away from them.
  const { walkTo, walkSteps, awayTo, awaySteps, route } = breathWalks(bot, feet, clear, away, outOfReach, open, solid);
  // The walk goes by the cells the search found, step by step as a player walks (4j review: given to
  // the pathfinder, the walk away down a one-wide stair became "two up, then dig down through a step"
  // to keep out of the cloud's cost, and the step, cobblestone dug by hand, held it there for 6 s).
  const walk = (to: Vec3, steps: number, isAway: boolean): Way => ({
    name: `a walk of ${steps} blocks${isAway ? " away" : ""}`,
    ms: WALK_START_MS + steps * WALK_MS_PER_STEP,
    away: isAway,
    go: () => walkCells(ctx, route(to), Math.min(8000, 1000 + steps * 700))
  });
  if (awayTo) ways.push(walk(awayTo, awaySteps, true));
  if (walkTo && (!awayTo || !walkTo.equals(awayTo))) ways.push(walk(walkTo, walkSteps, false));
  if (!walkTo && !awayTo) refused.push(`walk: no cell clear of the clouds within ${WALK_STEPS} steps of walkable ground`);

  // Off the edge, with a full water bucket, from a perch where no walk goes away (a tower's top): a
  // drop the fall reflex catches, landing away from the clouds (4j). Failing that, one whose landing
  // is out of every cloud's reach for the next seconds (4j round 1: a cloud on the ground by the
  // tower's foot, from the fire before, left no landing away, and the bot went one up on the top,
  // where the fire was aimed, twice). From the ground a walk goes away.
  if (!awayTo && canDrop(bot)) {
    const nearest = (q: Vec3Like): number => Math.min(...clouds.map((c) => Math.hypot(q.x - c.position.x, q.z - c.position.z)));
    const score = (d: Drop): number => -nearest(d.prediction.feet);
    // The landing well under a cloud is out of its reach too: across from it, or 4 or more below it.
    const below = (cell: Vec3): boolean => clouds.every((c) => cell.y <= c.position.y - 4 || Math.hypot(cell.x + 0.5 - c.position.x, cell.z + 0.5 - c.position.z) > radiusIn(c, STAY_SECONDS) + 1);
    const awayDrop = findDrops(bot, score, (d) => {
      const cell = d.prediction.feet.floored();
      return below(cell) && clear(cell) && outOfReach(cell);
    })[0];
    const drop = awayDrop ?? findDrops(bot, score, (d) => outOfReach(d.prediction.feet.floored()) && clouds.every((c) => !inCloud(c, d.prediction.feet, LANDING_CLEAR_SECONDS)))[0];
    if (drop) {
      ways.push({
        name: `a drop of ${Math.round(drop.height)} blocks${awayDrop ? "" : ", beside a cloud below"}`,
        ms: 1500 + drop.height * 25,
        away: true,
        go: async () => {
          const account = await takeDrop(ctx, drop);
          return /water placed/.test(account) ? null : account;
        }
      });
    } else refused.push("drop: none caught and out of the clouds");
  }

  // Up, one to three blocks, by jump and place; what is over the head is dug out first if it digs fast.
  if (!pillarBlockCarried(bot)) refused.push("up: no blocks to step up on");
  else {
    let why = "three up is still in a cloud";
    let ms = 0;
    for (let k = 1; k <= 3; k++) {
      const headRoom = feet.offset(0, k + 1, 0);
      const dig = digMs(headRoom);
      if (dig === null) {
        why = `the ${bot.blockAt(headRoom)?.name ?? "block"} ${k + 1} above the feet does not dig fast`;
        break;
      }
      if (!outOfReach(feet.offset(0, k, 0))) {
        why = "a step up would be in the sitting dragon's reach";
        break;
      }
      ms += dig + STEP_UP_MS;
      if (clear(feet.offset(0, k, 0))) {
        const steps = k;
        ways.push({ name: `${k} up`, ms, go: () => climb(ctx, steps) });
        why = "";
        break;
      }
    }
    if (why) refused.push(`up: ${why}`);
  }

  // Down, one to four blocks, each dug under the feet with a floor under it.
  {
    let why = "four down is still in a cloud";
    let ms = 0;
    for (let k = 1; k <= 4; k++) {
      const under = feet.offset(0, -k, 0);
      const dig = digMs(under);
      if (!solid(under)) {
        why = `nothing to dig ${k} under the feet`;
        break;
      }
      if (dig === null) {
        why = `the ${bot.blockAt(under)?.name ?? "block"} ${k} under the feet does not dig fast`;
        break;
      }
      if (!solid(feet.offset(0, -k - 1, 0))) {
        why = `no floor under the block ${k} under the feet`;
        break;
      }
      ms += dig + STEP_DOWN_MS;
      if (clear(feet.offset(0, -k, 0))) {
        const steps = k;
        ways.push({ name: `${k} down`, ms, go: () => digDownSteps(ctx, steps) });
        why = "";
        break;
      }
    }
    if (why) refused.push(`down: ${why}`);
  }

  const here = (): string => {
    const p = roundPos(bot.entity.position);
    return `(${p.x}, ${p.y}, ${p.z})`;
  };
  const outNow = (): boolean => !breathClouds(bot).some((c) => inCloud(c, bot.entity.position));
  const overhead = (): string => {
    const note = cloudOverhead(bot);
    return note ? `; ${note}` : "";
  };

  // Away first: a way that ends above or under a cloud, or beside it, leaves the bot where the fire
  // lands (one up is still the quickest out of one cloud, and the way when no other goes away).
  ways.sort((a, b) => Number(!!b.away) - Number(!!a.away) || a.ms - b.ms);
  // What the reaction was at when it was stopped (a death, the time limit): in 4j round 1 two deaths
  // came during a reaction whose line said only "stopped: the bot died".
  let at = "the ways";
  const noting = (error: unknown): never => {
    if (error instanceof Error && !error.message.includes(" (during ")) error.message = `${error.message} (during ${at}${refused.length > 0 ? `; ${refused.join("; ")}` : ""})`;
    throw error;
  };
  for (const way of ways.slice(0, 2)) {
    at = way.name;
    const why = await way.go().catch(noting);
    if (!why && outNow()) return `out of the breath at ${here()}, ${way.name}${overhead()}`;
    refused.push(`${way.name}: ${why ?? "still in a cloud after it"}`);
    // The ways were planned from where the bot stood; once a way has taken it elsewhere and left it in
    // the breath, they are planned again from there, once (4j review: after a walk that stopped a step
    // down a stair, the one up planned for the top step went into the cloud).
    const now = standingCell(bot) ?? bot.entity.position.floored();
    if (!replanned && !now.equals(feet)) {
      const next = await leaveBreath(ctx, true);
      return `${next} (after ${refused.join("; ")})`;
    }
  }

  // No plain way, or it did not do: the pathfinder, digging and building as it must, through the cloud if that is the way.
  at = "the pathfinder";
  try {
    await runGoal(ctx, new GoalOutOfBreath(breathClouds(bot), outOfReach), PATHFINDER_ESCAPE_MS, "out of the breath");
    await waitFor(ctx, () => bot.entity.onGround, 1000, 50);
    if (outNow()) return `out of the breath at ${here()}, by the pathfinder${overhead()}`;
    refused.push("the pathfinder: still in a cloud at its end");
  } catch (error) {
    if (ctx.signal.aborted) noting(error);
    refused.push(`the pathfinder: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (outNow()) return `out of the breath at ${here()}${overhead()}`;
  const tried = ways.length > 0 || refused.some((r) => r.startsWith("the pathfinder: still"));
  return tried ? `still in the breath at ${here()} (${refused.join("; ")})` : `nowhere to go out of the breath (${refused.join("; ")}); stayed`;
}

/** Ms to dig the block with the best tool the bot carries for it. */
function digTimeWithBest(bot: Bot, block: Block): number {
  let tool: string | null = null;
  try {
    tool = pickTool(bot, block, true);
  } catch {
    tool = null;
  }
  const item = tool ? bot.inventory.items().find((i) => i.name === tool) : undefined;
  return block.digTime(item?.type ?? null, false, false, false, [], bot.entity.effects);
}

/** `steps` up by jump and place, digging out what is over the head first. */
/**
 * Walks the cells one after the other, each a block up, down or level from the last, as a player
 * walks: facing the next cell, forward, a jump for a step up. Returns why not, or null when it is on
 * the last one.
 */
async function walkCells(ctx: ActionContext, cells: Vec3[], timeoutMs: number): Promise<string | null> {
  const { bot } = ctx;
  if (cells.length === 0) return null;
  stopNavigation(bot);
  bot.clearControlStates();
  const deadline = Date.now() + timeoutMs;
  const inCell = (p: Vec3, c: Vec3): boolean => Math.floor(p.x) === c.x && Math.floor(p.z) === c.z && Math.abs(p.y - c.y) < 0.6;
  let i = 0;
  try {
    for (;;) {
      const p = bot.entity.position;
      // Ahead of the cell it was making for (carried on past it): on from there.
      for (let j = cells.length - 1; j > i; j--) {
        if (inCell(p, cells[j])) {
          i = j;
          break;
        }
      }
      const cell = cells[i];
      const last = i === cells.length - 1;
      const dx = cell.x + 0.5 - p.x;
      const dz = cell.z + 0.5 - p.z;
      if (inCell(p, cell) && bot.entity.onGround && (!last || Math.hypot(dx, dz) < 0.3)) {
        if (last) return null;
        i += 1;
        continue;
      }
      if (Date.now() > deadline) {
        const at = roundPos(p);
        // What it was making for (4k: in g2 a walk did not leave its cell, and the trace could not say why).
        const from = p.floored();
        const step = `${cell.x - from.x}, ${cell.y - from.y}, ${cell.z - from.z}`;
        const there = [bot.blockAt(cell)?.name, bot.blockAt(cell.offset(0, 1, 0))?.name, bot.blockAt(cell.offset(0, -1, 0))?.name].join("/");
        return `stopped at (${at.x}, ${at.y}, ${at.z}), ${cells.length - i} of ${cells.length} steps short (the next step ${step}, there ${there}; ${bot.entity.onGround ? "on the ground" : "in the air"})`;
      }
      await bot.look(Math.atan2(-dx, -dz), 0, true);
      bot.setControlState("forward", true);
      bot.setControlState("jump", bot.entity.onGround && cell.y > p.y + 0.5);
      await sleep(ctx, 50);
    }
  } finally {
    bot.clearControlStates();
    await waitFor(ctx, () => bot.entity.onGround, 1000, 50).catch(() => null);
  }
}

async function climb(ctx: ActionContext, steps: number): Promise<string | null> {
  const { bot } = ctx;
  for (let i = 0; i < steps; i++) {
    const feet = standingCell(bot) ?? bot.entity.position.floored();
    const over = bot.blockAt(feet.offset(0, 2, 0));
    if (over && over.boundingBox === "block") {
      const tool = pickTool(bot, over, true);
      if (tool) await equipUnlocked(ctx, tool);
      stopNavigation(bot);
      // old4 (breathKnobs.climbConfirm): the server's word on the cell before the step's block goes into the hand; a dig it
      // did not take is put back (confirmDig) and dug once more.
      for (let attempt = 0; ; attempt++) {
        const block = bot.blockAt(over.position);
        if (!block || block.boundingBox !== "block") break;
        const watch = breathKnobs.climbConfirm ? watchCell(bot, block.position) : null;
        try {
          await guarded(ctx, bot.dig(block, true), { timeoutMs: BREATH_DIG_MS + 2000, cancel: () => bot.stopDigging(), what: `digging the ${block.name} over the head` });
        } catch (error) {
          watch?.stop();
          if (ctx.signal.aborted) throw error;
          return `digging the ${block.name} over the head failed`;
        }
        if (!watch) break;
        try {
          await confirmDig(bot, watch, block.position, block.stateId, block.name);
          break;
        } catch {
          throwIfAborted(ctx);
          if (attempt >= 1) return `digging the ${block.name} over the head was not taken by the server, twice`;
        }
      }
      await waitFor(ctx, () => bot.blockAt(over.position)?.boundingBox !== "block", 1000, 25);
    }
    // Three above the ground the reaction started from at most (5l, climbRule.ts).
    if (!mayStandAt(reactionGround(bot), feet.y + 1)) return "three above the ground already";
    const why = await stepUpOrWhy(ctx);
    if (why) return why;
  }
  return null;
}

/** `steps` down, each a block dug under the feet. */
async function digDownSteps(ctx: ActionContext, steps: number): Promise<string | null> {
  for (let i = 0; i < steps; i++) {
    const why = await stepDownOrWhy(ctx, BREATH_DIG_MS);
    if (why) return why;
  }
  return null;
}
