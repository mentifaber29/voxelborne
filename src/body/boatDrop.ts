// Down a drop in a boat (5t, the owner's idea). In the Nether a water bucket does not work, and
// getting far down is often impossible by building: it is all ledges. A player places a boat at the
// edge, gets in, drives forward until it falls off with them in it, and picks it up again at the
// bottom: no damage from any height, and fast. It must not end in lava.
//
// The mechanics, measured on the 1.21.11 server (docs/phases/5t.md, boatFall.series.ts): a player in a
// boat takes no fall damage and the boat stays whole from 5 to 80 blocks onto netherrack, blackstone,
// soul sand, basalt and magma; into lava the boat burns and the bot is in the lava.
//
// How the boat moves with this client: in Java the controlling passenger's client simulates its boat
// and sends where it is (`vehicle_move`); the server moves a player-controlled boat by those packets
// only (it checks each against its own collision and resets one that moved wrongly), never by
// physics of its own. mineflayer stops its own physics on a mount and does not simulate boats, so a
// mounted bot's boat would hang still at the edge. The ride here is the client's part as a vanilla
// client runs it, tick by tick (boatPhysics.ts: friction, gravity, the forward push, collisions), and
// sends what a vanilla client sends each tick: the paddles (`steer_boat`), the look, the boat's
// position (`vehicle_move` with on-ground), and the movement keys (`player_input`) when they change.
// Forward is held until the boat is in the air and let go then; the dismount is the sneak key (shift
// in `player_input`; mineflayer's own dismount presses jump, which does nothing in 1.21.11).
//
// Placing goes through a player's reach and sight: the edge block's top face, at the point looked at,
// in sight within 4.5 (the server places the boat where its own ray from the eyes meets the block);
// both packets a vanilla right click sends (`use_item_on`, then `use_item` with the look). The mount
// is a click on the boat's box in sight within 3. The boat is broken as a player breaks it (hits with
// the best weapon carried, each at full charge) and its drop walked onto.
//
// Safe means (judgeRide): the ride as the boat will make it, planned with the same ticks, leaves the
// edge and comes to rest on ground the drop of BOAT_MIN_DROP or more below; nothing on its way or at
// the rider's head (lava, fire, a block, water, cobwebs, cactus); no lava or fire within 1 of where it
// comes to rest (the landing's level, one under, one over), nor under the blocks it lands on. In the
// vanilla profile it judges only by what the eyes see: from the edge, leaning out over it sneaking as
// a player does, the cells of the way down, the blocks it lands on and the cells it ends in must be
// in sight, and lava is looked for among the cells round the landing that are; with the bottom not
// in sight it does not go.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { BOAT_HEIGHT, BOAT_WIDTH, boatTick, planRide, rideKeys, yawToward, NO_INPUT, type BoatBlock, type BoatInput, type BoatState, type BoatWorld, type RideControl, type RidePlan } from "./boatPhysics";
import { itemEntityIds, pickUpNewDrops } from "./blocks";
import { boatSweepSpares, hitOffGround } from "./boatSweep";
import { chooseWeapon } from "./combat";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked, findCarried } from "./items";
import { working } from "./lag";
import { roundPos, runGoal, stopNavigation } from "./nav";
import { inSightOnly, perceptionOf } from "./perception";
import { blockInSight, eyePosition } from "./sight";
import { BLOCK_INTERACTION_RANGE, entityInReach, faceSight } from "./vanilla";

/** The boats there are (1.21: no crimson or warped boat: boats come from the overworld). */
export const BOAT_ITEMS = ["oak_boat", "spruce_boat", "birch_boat", "jungle_boat", "acacia_boat", "cherry_boat", "dark_oak_boat", "pale_oak_boat", "mangrove_boat", "bamboo_raft"];
/** A drop worth a boat: more than a fall a player takes no damage from (3). */
export const BOAT_MIN_DROP = 4;
/** Edges are looked for this far from the bot. */
export const BOAT_SEARCH = 10;
/** In the vanilla profile, edges walked to and leaned out at before it gives up. */
const LOOKS = 4;
/**
 * 14z, z14j-s1 (line a1f6ae18, server 1, the Nether, vanilla perception, 297.0 min): mc.goTo toward the portal 358 off from a
 * shelf over the lava sea, no way on foot and none with bridges (no pickaxe, no blocks to bridge with), then goTo's boat (5t):
 * boatDown judged its edges, up to 80 rides planned with each cell's sight a ray from the eyes, in one piece. The event loop
 * was held 28,072 ms, no keep-alive was answered, and the server timed the bot out ("disconnect.timeout") at 297.2 min, no
 * death. The same judging had held the loop 1.0 to 4.9 s in each of the run's five goTos before that reached the boat; on
 * the run's world 2.1 to 11 s a call, 3 to 5 s offline (60 ms in the open profile); not a stall of the host (the run's other
 * eval process ran on): the same piece, stretched by the CPU the process got then (the drill starved of CPU: 71 to 184 s,
 * timed out). With `slices` the edges are judged as before (the same, in the same order) in slices of JUDGE_SLICE_MS with the
 * event loop let run between them, as wayRound and planWithBridges plan in the plugin's slices (5q); off: in one piece (the
 * line). docs/phases/14z.md.
 */
export const boatJudgeKnobs = { slices: true };
/** 14z: the edges are judged this long at most before the event loop is let run (the plugin's tick slice). */
export const JUDGE_SLICE_MS = 40;
/** The rider's feet under the boat's bottom: the boat's passenger point 0.1875 up, the player's 0.6 (measured: 30.5875 in a boat at 31). */
export const RIDER_DY = -0.4125;
/** The rider's head over the boat's bottom (the player's box is 1.8 high). */
const RIDER_TOP = RIDER_DY + 1.8;
/** The ride's ticks with forward held before it counts as blocked at the edge. */
const MAX_DRIVE_TICKS = 60;
/** At most this many ticks are caught up at once after a stall (each a vehicle_move): under the server's 10 blocks a tick. */
const CATCH_UP = 2;
const TICK_MS = 50;

const BURNS = new Set(["lava", "fire", "soul_fire", "campfire", "soul_campfire"]);
const HARMS = new Set(["cactus", "sweet_berry_bush", "wither_rose", "pointed_dripstone", "cobweb", "powder_snow"]);
const WATER = new Set(["water", "bubble_column"]);
const FRICTION: Record<string, number> = { ice: 0.98, packed_ice: 0.98, frosted_ice: 0.98, blue_ice: 0.989, slime_block: 0.8 };
const SPEED_FACTOR: Record<string, number> = { soul_sand: 0.4, honey_block: 0.4 };

// ---------------------------------------------------------------------------------------------
// What the bot knows of the world: everything in the open profile, what the eyes see in the vanilla.

/** A block as the planner needs it; null where the client has no chunk. */
export interface ViewBlock {
  name: string;
  shapes: number[][];
}

export interface DropView {
  block(x: number, y: number, z: number): ViewBlock | null;
  /** In sight (the open profile: always). */
  seen(x: number, y: number, z: number): boolean;
}

const UNSEEN: BoatBlock = { name: "unseen", shapes: [], friction: 0.6, speedScale: 1 };

/** The boat's world through a view: a block out of sight has no shape (the plan cannot rest on it). */
export function boatWorldOf(view: DropView): BoatWorld {
  return (x, y, z) => {
    const b = view.block(x, y, z);
    if (!b) return null;
    if (!view.seen(x, y, z)) return UNSEEN;
    return { name: b.name, shapes: b.shapes, friction: FRICTION[b.name] ?? 0.6, speedScale: SPEED_FACTOR[b.name] ?? 1 };
  };
}

/** The bot's view: the loaded world, and in the vanilla profile what is in sight from any of `eyes` (cached). */
export function botView(bot: Bot, vanilla: boolean): DropView & { addEyes(eye: Vec3): void } {
  const eyes: Vec3[] = [eyePosition(bot)];
  const cache = new Map<string, boolean>();
  const feet = bot.entity.position.floored();
  return {
    block(x, y, z) {
      const b = bot.blockAt(new Vec3(x, y, z), false);
      if (!b) return null;
      return { name: b.name, shapes: (b as unknown as { shapes?: number[][] }).shapes ?? [] };
    },
    seen(x, y, z) {
      if (!vanilla) return true;
      // Where its own feet and head are, and what it stands on.
      if (x === feet.x && z === feet.z && y >= feet.y - 1 && y <= feet.y + 1) return true;
      const key = `${x},${y},${z}`;
      let s = cache.get(key);
      if (s === undefined) {
        s = eyes.some((eye) => blockInSight(bot, { x, y, z }, eye));
        cache.set(key, s);
      }
      return s;
    },
    addEyes(eye: Vec3) {
      eyes.push(eye.clone());
      for (const [k, v] of cache) if (!v) cache.delete(k);
    }
  };
}

// ---------------------------------------------------------------------------------------------
// The decisions (pure: unit tests in boatDrop.test.ts).

export interface Dir {
  x: number;
  z: number;
}
export const DIRS: Dir[] = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 }
];
const dirName = (d: Dir): string => (d.x === 1 ? "east" : d.x === -1 ? "west" : d.z === 1 ? "south" : "north");

/** An edge to go off: the block at the edge, the way off it, where the bot stands, where it aims. */
export interface EdgeCandidate {
  /** The last block of floor (the boat is placed on its top). */
  floor: Vec3Like;
  dir: Dir;
  /** The feet cell the bot places from: one behind the edge block, or beside it (never on it: the boat would be placed into the bot). */
  stand: Vec3Like;
  /** The point on the floor block's top the bot looks at: the boat is placed there. */
  aim: Vec3Like;
  /** The boat's yaw as placed: the look from the stand to the aim (the game's degrees). */
  yaw: number;
  /** The way off (the game's degrees): the ride turns the boat to it first when it was placed at an angle. */
  driveYaw: number;
  /** How far the bot is from the stand cell. */
  walk: number;
  /** Open cells under the cell beyond the edge, as far as known. */
  openBelow: number;
}

const isOpen = (b: ViewBlock | null): boolean => !!b && b.shapes.length === 0 && !BURNS.has(b.name) && !HARMS.has(b.name) && !WATER.has(b.name);
/** The top of a block whose shape is one flat box over the whole cell, 0.8 high or more (a full block, soul sand), else null. */
function flatTop(b: ViewBlock | null): number | null {
  if (!b || b.shapes.length !== 1) return null;
  const [x0, y0, z0, x1, y1, z1] = b.shapes[0];
  return x0 <= 0 && y0 <= 0 && z0 <= 0 && x1 >= 1 && z1 >= 1 && y1 >= 0.8 && y1 <= 1 ? y1 : null;
}
const isFullCube = (b: ViewBlock | null): boolean => flatTop(b) === 1;

/** How far the aim point lies past the floor block's middle toward the edge. */
const AIM_OUT = 0.35;
/** For a stand beside the edge block, how far the aim lies past its middle away from the stand. */
const AIM_AWAY = 0.3;
/** The aim shifted across the way off, off a block beside the edge: the boat's box then just clears it. */
const AIM_SHIFT = 0.2;
/** Blocks whose outline (what the server's ray meets) is a whole cube over a lower collision top: the boat is placed on the outline. */
const OUTLINE_FULL = new Set(["soul_sand", "mud"]);
const PLAYER_HALF = 0.3;
const PLAYER_HEIGHT = 1.8;

/** The player's box at `feet` and the boat's at `aim` overlap: the server refuses a boat placed into a player (players are pushable, the boat collides with them). */
export function boatIntoPlayer(aim: Vec3Like, feet: Vec3Like, margin = 0): boolean {
  const h = BOAT_WIDTH / 2 + PLAYER_HALF + margin;
  return Math.abs(aim.x - feet.x) < h && Math.abs(aim.z - feet.z) < h && feet.y < aim.y + BOAT_HEIGHT && feet.y + PLAYER_HEIGHT > aim.y;
}

/**
 * Edges within `maxDistance` of the feet: a block with a flat top (a full block, soul sand) and room
 * for the boat over it, beside it the way off: the cell at the boat's level open and the column under
 * it open for `minDrop` or more (or not seen yet: a player sees the ground end, not how deep). The bot
 * stands one behind the edge block, or beside it, on floor of the same height with room for the body
 * (never on the edge block: a boat cannot be placed into its placer; so no edge off a pillar's top).
 * Nearest first. `stats.noStand` counts edges with no such stand.
 */
export function findEdges(view: DropView, feet: Vec3Like, options: { maxDistance?: number; minDrop?: number; dirs?: Dir[]; stats?: { noStand: number } } = {}): EdgeCandidate[] {
  const max = options.maxDistance ?? BOAT_SEARCH;
  const minDrop = options.minDrop ?? BOAT_MIN_DROP;
  const out: EdgeCandidate[] = [];
  for (let dx = -max; dx <= max; dx++) {
    for (let dz = -max; dz <= max; dz++) {
      if (dx * dx + dz * dz > max * max) continue;
      for (let dy = -4; dy <= 3; dy++) {
        const fx = feet.x + dx;
        const fy = feet.y - 1 + dy;
        const fz = feet.z + dz;
        const floor = view.block(fx, fy, fz);
        const top = flatTop(floor);
        if (top === null || BURNS.has(floor!.name) || floor!.name === "magma_block") continue;
        if (!view.seen(fx, fy, fz)) continue;
        // Room for the boat (and the rider's head) over it.
        if (!isOpen(view.block(fx, fy + 1, fz)) || !isOpen(view.block(fx, fy + 2, fz))) continue;
        for (const d of options.dirs ?? DIRS) {
          const bx = fx + d.x;
          const bz = fz + d.z;
          const beyond = view.block(bx, fy + 1, bz);
          if (!isOpen(beyond) || !view.seen(bx, fy + 1, bz)) continue;
          // The column under it: open as far as it is seen.
          let open = 0;
          for (let y = fy; y > fy - 128; y--) {
            const b = view.block(bx, y, bz);
            if (!b) break;
            if (!view.seen(bx, y, bz)) {
              open = Math.max(open, minDrop);
              break;
            }
            if (b.shapes.length > 0 || BURNS.has(b.name) || WATER.has(b.name)) break;
            open++;
          }
          if (open < minDrop) continue;
          // Where to stand: behind the edge block, else beside it; floor of the same height with room.
          const perp = { x: -d.z, z: d.x };
          let stand: Vec3Like | null = null;
          let aim: Vec3Like | null = null;
          for (const o of [{ x: -d.x, z: -d.z }, perp, { x: -perp.x, z: -perp.z }]) {
            const sx = fx + o.x;
            const sz = fz + o.z;
            const sTop = flatTop(view.block(sx, fy, sz));
            if (sTop === null || Math.abs(sTop - top) > 0.2 || BURNS.has(view.block(sx, fy, sz)!.name) || view.block(sx, fy, sz)!.name === "magma_block") continue;
            if (!isOpen(view.block(sx, fy + 1, sz)) || !isOpen(view.block(sx, fy + 2, sz)) || !view.seen(sx, fy, sz)) continue;
            // Across the way off: in the middle, or shifted to one side where a block beside the edge
            // takes the boat's room on the other (the boat is 1.375 wide: a gap of one does not take it).
            const behindIt = o.x === -d.x && o.z === -d.z;
            const shifts = behindIt ? [0, AIM_SHIFT, -AIM_SHIFT] : [AIM_AWAY, AIM_SHIFT];
            const lat = behindIt ? perp : { x: -o.x, z: -o.z };
            // On the outline's top, where the server's ray meets the block (5t part 2: on soul sand the
            // ray met the outline 0.125 above the collision top, nearer the bot, and the boat's box,
            // shifted to clear a block beside it, came 0.0125 into that block: three clicks placed nothing).
            const aimY = fy + (OUTLINE_FULL.has(floor!.name) ? 1 : top);
            for (const shift of shifts) {
              const a = { x: fx + 0.5 + d.x * AIM_OUT + lat.x * shift, y: aimY, z: fz + 0.5 + d.z * AIM_OUT + lat.z * shift };
              if (boatIntoPlayer(a, { x: sx + 0.5, y: fy + sTop, z: sz + 0.5 }) || placeable(view, a) !== null) continue;
              aim = a;
              break;
            }
            if (!aim) continue;
            stand = { x: sx, y: fy + 1, z: sz };
            break;
          }
          if (!stand || !aim) {
            if (options.stats) options.stats.noStand++;
            continue;
          }
          const walk = Math.hypot(stand.x - feet.x, stand.y - feet.y, stand.z - feet.z);
          const yaw = yawToward(aim.x - (stand.x + 0.5), aim.z - (stand.z + 0.5));
          out.push({ floor: { x: fx, y: fy, z: fz }, dir: d, stand, aim, yaw, driveYaw: yawToward(d.x, d.z), walk, openBelow: open });
        }
      }
    }
  }
  return out.sort((a, b) => a.walk - b.walk);
}

export type DropVerdict =
  | { ok: true; drop: number; landing: Vec3Like; unseenNear: number }
  | { ok: false; kind: "blocked" | "unknown" | "small" | "unsafe" | "unseen"; why: string };

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const at = (k: string): [number, number, number] => k.split(",").map(Number) as [number, number, number];
const where = (x: number, y: number, z: number): string => `(${x}, ${y}, ${z})`;

/** Cells a box overlaps. */
function boxCells(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  const e = 1e-7;
  for (let x = Math.floor(minX + e); x <= Math.floor(maxX - e); x++) {
    for (let y = Math.floor(minY + e); y <= Math.floor(maxY - e); y++) {
      for (let z = Math.floor(minZ + e); z <= Math.floor(maxZ - e); z++) out.push([x, y, z]);
    }
  }
  return out;
}

/**
 * Whether the ride is safe, by what the view knows: it leaves the edge, comes to rest `minDrop` or
 * more lower, passes nothing that burns, harms or holds it, keeps the rider's head out of blocks,
 * and ends with no lava or fire within 1 of where it rests nor under it. In a view of what is in
 * sight, the way down, the blocks it lands on and the cells it ends in must be seen.
 */
export function judgeRide(plan: RidePlan, view: DropView, options: { minDrop?: number; lowestY?: number } = {}): DropVerdict {
  const minDrop = options.minDrop ?? BOAT_MIN_DROP;
  if (plan.outcome === "never_fell") return { ok: false, kind: "blocked", why: `the boat does not get off the edge (stopped at ${fmt(plan.landing)})` };
  if (plan.outcome === "unknown") return { ok: false, kind: "unknown", why: "the way down reaches ground that is not loaded" };
  if (plan.outcome === "too_long" || !plan.landing) {
    // 12i (z11g-s8, a perch 18 over the lava sea): no eye sees into a fluid, so the lava under the sea's top layer and the floor
    // under it are out of sight, and the ride sinks through them and never rests. The lava seen on the way down is said, not
    // "out of sight": its four edges read so, and the model asked for a way down there five times. The kind stays "unseen" (the
    // edge looked at closer, as before: boatDown's time, and so a walk's time for its lava bridges after it, unchanged).
    for (const k of plan.cells) {
      const [x, y, z] = at(k);
      const b = view.block(x, y, z);
      if (b && BURNS.has(b.name) && view.seen(x, y, z)) return { ok: false, kind: "unseen", why: `${b.name} at ${where(x, y, z)} on the way down, no ground seen above it` };
    }
    return { ok: false, kind: "unseen", why: "the bottom is out of sight: no ground under the edge as far as the eyes see" };
  }
  const rest = plan.landing;
  // Everything the boat passes.
  for (const k of plan.cells) {
    const [x, y, z] = at(k);
    const b = view.block(x, y, z);
    if (!b) return { ok: false, kind: "unknown", why: `${where(x, y, z)} on the way down is not loaded` };
    if (!view.seen(x, y, z)) return { ok: false, kind: "unseen", why: `${where(x, y, z)} on the way down is not in sight` };
    if (BURNS.has(b.name)) return { ok: false, kind: "unsafe", why: `${b.name} at ${where(x, y, z)} on the way down` };
    if (HARMS.has(b.name)) return { ok: false, kind: "unsafe", why: `${b.name} at ${where(x, y, z)} on the way down` };
    if (WATER.has(b.name)) return { ok: false, kind: "unsafe", why: `water at ${where(x, y, z)} on the way down: the boat floats there (no boat drop over water)` };
  }
  // The rider's upper body, along the whole way: not in a block (it would suffocate), not in fire.
  const headCells = new Set<string>();
  for (const s of plan.path) for (const [x, y, z] of boxCells(s.x - 0.3, s.y + 0.6, s.z - 0.3, s.x + 0.3, s.y + RIDER_TOP, s.z + 0.3)) headCells.add(key(x, y, z));
  for (const k of headCells) {
    const [x, y, z] = at(k);
    const b = view.block(x, y, z);
    if (!b) return { ok: false, kind: "unknown", why: `${where(x, y, z)} at the rider's head is not loaded` };
    if (!view.seen(x, y, z)) return { ok: false, kind: "unseen", why: `${where(x, y, z)} at the rider's head is not in sight` };
    if (b.shapes.length > 0) return { ok: false, kind: "blocked", why: `${b.name} at ${where(x, y, z)} would be at the rider's head` };
    if (BURNS.has(b.name)) return { ok: false, kind: "unsafe", why: `${b.name} at ${where(x, y, z)} at the rider's head` };
  }
  const drop = Math.round(plan.drop * 100) / 100;
  if (plan.drop < minDrop) return { ok: false, kind: "small", why: `a drop of ${drop}, under ${minDrop}: walk or step down instead` };
  // Not lower than the caller allows (the fortress search keeps above the lava sea: SEARCH_FLOOR).
  if (options.lowestY !== undefined && plan.landing.y < options.lowestY) return { ok: false, kind: "unsafe", why: `it would come down at y ${Math.floor(plan.landing.y)}, under y ${options.lowestY}` };
  // What it comes to rest on: the blocks whose shapes meet a sliver under the box.
  const h = BOAT_WIDTH / 2;
  const minX = rest.x - h;
  const maxX = rest.x + h;
  const minZ = rest.z - h;
  const maxZ = rest.z + h;
  const supportY = Math.floor(rest.y - 0.001);
  const supports: Array<[number, number, number, string]> = [];
  for (let x = Math.floor(minX); x <= Math.floor(maxX - 1e-7); x++) {
    for (let z = Math.floor(minZ); z <= Math.floor(maxZ - 1e-7); z++) {
      for (const y of [supportY, supportY - 1]) {
        const b = view.block(x, y, z);
        if (!b || !view.seen(x, y, z)) continue;
        const meets = b.shapes.some((s) => x + s[0] < maxX && x + s[3] > minX && z + s[2] < maxZ && z + s[5] > minZ && y + s[4] >= rest.y - 0.002 && y + s[4] <= rest.y + 0.002);
        if (meets) supports.push([x, y, z, b.name]);
      }
    }
  }
  if (supports.length === 0) return { ok: false, kind: "unseen", why: `the ground it would land on at ${fmt(rest)} is not in sight` };
  for (const [x, y, z, name] of supports) {
    if (BURNS.has(name) || HARMS.has(name)) return { ok: false, kind: "unsafe", why: `it would land on ${name} at ${where(x, y, z)}` };
  }
  // No lava or fire within 1 of where it rests: its level, one under, one over; and none under the
  // blocks it rests on. The cells it rests in must be seen; of the ring, those seen are looked at.
  const restLo = Math.floor(rest.y + 1e-7);
  const restHi = Math.floor(rest.y + BOAT_HEIGHT - 1e-7);
  let unseenNear = 0;
  for (let x = Math.floor(minX) - 1; x <= Math.floor(maxX - 1e-7) + 1; x++) {
    for (let z = Math.floor(minZ) - 1; z <= Math.floor(maxZ - 1e-7) + 1; z++) {
      const inFoot = x >= Math.floor(minX) && x <= Math.floor(maxX - 1e-7) && z >= Math.floor(minZ) && z <= Math.floor(maxZ - 1e-7);
      for (let y = supportY - 1; y <= restHi + 1; y++) {
        const b = view.block(x, y, z);
        if (!b) continue;
        const seen = view.seen(x, y, z);
        if (!seen) {
          if (inFoot && y >= restLo && y <= restHi) return { ok: false, kind: "unseen", why: `${where(x, y, z)}, where the boat would come to rest, is not in sight` };
          if (y >= restLo && y <= restHi) unseenNear++;
          continue;
        }
        if (BURNS.has(b.name)) return { ok: false, kind: "unsafe", why: `${b.name} at ${where(x, y, z)}, within 1 of where it would land at ${fmt(rest)}` };
      }
    }
  }
  // Well inside (as 4j's planned drops): no drop of more than 3 under any column the boat rests over or
  // beside, as far as it is seen. In 5t's run 6 a boat came to rest on a shelf, half over its edge; the
  // server let the bot out onto the boat, and when the boat was broken the bot fell 15.6 off the shelf
  // (12 damage).
  for (let x = Math.floor(minX) - 1; x <= Math.floor(maxX - 1e-7) + 1; x++) {
    for (let z = Math.floor(minZ) - 1; z <= Math.floor(maxZ - 1e-7) + 1; z++) {
      let open = 0;
      for (let y = restLo; y > restLo - 8; y--) {
        const b = view.block(x, y, z);
        if (!b || !view.seen(x, y, z) || b.shapes.length > 0) break;
        if (y < restLo) open++;
        if (BURNS.has(b.name)) break;
      }
      if (open > 3) return { ok: false, kind: "unsafe", why: `a drop of ${open > 7 ? "8 or more" : open} beside where it would land at ${fmt(rest)} (at ${x}, ${z}): it would come down on a ledge` };
    }
  }
  return { ok: true, drop, landing: { x: rest.x, y: rest.y, z: rest.z }, unseenNear };
}

function fmt(p: Vec3Like | null): string {
  if (!p) return "?";
  const r = roundPos(p);
  return `(${r.x}, ${r.y}, ${r.z})`;
}

/** The ride from an edge, planned from the aim point (where the boat will be placed). */
export function planFromEdge(edge: EdgeCandidate, view: DropView, start?: { x: number; y: number; z: number; yaw: number }): RidePlan {
  const s = start ?? { x: edge.aim.x, y: edge.aim.y, z: edge.aim.z, yaw: edge.yaw };
  return planRide({ ...s, driveYaw: edge.driveYaw }, boatWorldOf(view), { maxDriveTicks: MAX_DRIVE_TICKS, maxTicks: 600 });
}

/** The boat placed at the aim point must not collide with a block (the server refuses it then). */
export function placeable(view: DropView, aim: Vec3Like): string | null {
  const h = BOAT_WIDTH / 2;
  for (const [x, y, z] of boxCells(aim.x - h, aim.y, aim.z - h, aim.x + h, aim.y + BOAT_HEIGHT, aim.z + h)) {
    const b = view.block(x, y, z);
    if (!b) return `${where(x, y, z)} is not loaded`;
    for (const s of b.shapes) {
      if (x + s[0] < aim.x + h && x + s[3] > aim.x - h && y + s[1] < aim.y + BOAT_HEIGHT && y + s[4] > aim.y && z + s[2] < aim.z + h && z + s[5] > aim.z - h) return `${b.name} at ${where(x, y, z)} is in the boat's room at the edge`;
    }
  }
  return null;
}

/** How good a safe drop is: a short walk, and toward the target when one is given. */
export function score(edge: EdgeCandidate, landing: Vec3Like | null, toward?: { x: number; y?: number; z: number }): number {
  if (!toward) return edge.walk;
  const p = landing ?? { x: edge.floor.x + 0.5 + edge.dir.x, y: edge.floor.y, z: edge.floor.z + 0.5 + edge.dir.z };
  const across = Math.hypot(p.x - toward.x, p.z - toward.z);
  const down = toward.y === undefined || !landing ? 0 : Math.abs(p.y - toward.y);
  return edge.walk + across + down;
}

// ---------------------------------------------------------------------------------------------
// The acting part.

export interface BoatDownOptions {
  /** Where the bot wants to get to: the drop whose landing is nearest it (and its height, with a y). */
  toward?: { x: number; y?: number; z: number };
  /** Edges are looked for this far (default 10). */
  maxDistance?: number;
  /** The least drop worth it (default 4). */
  minDrop?: number;
  /** No landing lower than this y (the fortress search's: never down to the lava sea). */
  lowestY?: number;
}

export interface BoatDownResult {
  descended: true;
  /** The edge block the boat went off, and which way. */
  edge: Vec3Like;
  direction: string;
  /** Where the boat came to rest, and where the bot stands now. */
  landedAt: Vec3Like;
  position: Vec3Like;
  /** Blocks down, from the boat on the edge to the boat at rest. */
  height: number;
  healthBefore: number;
  healthAfter: number;
  /** The boat picked up again. */
  boatBack: boolean;
  boatsLeft: number;
  seconds: number;
  /** Cells round the landing it could not see (vanilla), for the record. */
  unseenNearLanding?: number;
  /** The server took the bot out of the boat before it came to rest (the boat broke or burned: lava). */
  thrownOut?: boolean;
  note?: string;
}

export interface BoatDownState {
  events: string[];
  riding: boolean;
  dismounting: boolean;
  /** After a landing on magma: sneak is not let go while the bot stands on magma. */
  magmaHold: boolean;
  /** Let out onto the boat's top: physics held until the boat is broken. */
  onBoat: boolean;
  /** 11o: the boat under the feet while `onBoat` (its entity id), for the hold no call owns any more (strandedOnBoat). */
  boatId: number | null;
  /** 11o: the boat calls under way that may hold the bot on a boat's top (rowTo, the descent): a hold while none runs is no one's. */
  holders: number;
}
const states = new WeakMap<Bot, BoatDownState>();
/** The ride's state (7m: also the boat on the water's, boatWater.ts). */
export function stateOf(bot: Bot): BoatDownState {
  let s = states.get(bot);
  if (!s) {
    s = { events: [], riding: false, dismounting: false, magmaHold: false, onBoat: false, boatId: null, holders: 0 };
    states.set(bot, s);
  }
  return s;
}

/** Kept for the tests and the record, and said as the bot's "boat_down" event (the eval trace writes it). */
function note(bot: Bot, what: string): void {
  const s = stateOf(bot);
  s.events.push(`${new Date().toISOString().slice(11, 19)} ${what}`);
  if (s.events.length > 40) s.events.splice(0, s.events.length - 40);
  (bot as unknown as { emit(event: string, what: string): void }).emit("boat_down", what);
}

/** The lava sea's shore in the Nether: its surface at y 31, its shore's soul sand and lava pools up to here. */
export const NETHER_SHORE = 34;

/**
 * The lowest a landing may be: the caller's; else, with a goal's height, not more than 6 under it (a
 * descent that overshoots the goal far below leaves a climb back); else, in the Nether, not down at
 * the lava sea's shore (5t part 2: r1's descent toward a fortress at y 41 came down at 33.9 on the
 * shore's soul sand, lava 2 off, and the bot burned there 65 s later on its walk on).
 */
export function landingFloor(bot: Bot, options: BoatDownOptions): number | undefined {
  if (options.lowestY !== undefined) return options.lowestY;
  if (options.toward && typeof options.toward.y === "number") return Math.floor(options.toward.y) - 6;
  return normalizeDimension(bot.game?.dimension) === "the_nether" ? NETHER_SHORE : undefined;
}

/** Where boatDown last found no safe drop, and until when goTo leaves the boat alone there (it would look the same edges down again). */
const refusals = new WeakMap<Bot, Refusal>();
export const REFUSAL_MEMORY_MS = 60000;

/** A refusal remembered: where, until when, why, and the lowest landing it was judged with (landingFloor). */
export interface Refusal {
  at: Vec3Like;
  until: number;
  why: string;
  lowestY?: number | undefined;
}

/**
 * down2 (docs/phases/down2.md): a refusal no longer holds for a call with another lowest landing (`byLowest`). In down2's
 * run of `ac2-city-centre` at city C the model asked for y -40 over a hall whose floor lay at -49: every ride "would come down
 * at y -48, under y -46" (5t's lowest landing, 6 under the goal); its goTo for y -47 26 s later was answered with that refusal,
 * "looked at here less than a minute ago", where the rides were no longer under its lowest. Off: any refusal at the spot
 * within the minute holds, as before. The made edge (boatHole.ts) keeps its refusals so too.
 */
export const refusalKnobs = { byLowest: (process.env.DOWN2 ?? "on").trim().toLowerCase() !== "off" };

/** Whether a refusal remembered holds at `here` now for a call judged with `lowestY` (asked: undefined when the caller does not say). Pure. */
export function refusalHolds(r: Refusal | undefined, here: Vec3Like, now: number, asked?: { lowestY: number | undefined }): boolean {
  if (!r || now > r.until) return false;
  if (Math.hypot(here.x - r.at.x, here.y - r.at.y, here.z - r.at.z) > 2) return false;
  return !(refusalKnobs.byLowest && asked && asked.lowestY !== r.lowestY);
}

/** The reason boatDown gave at this spot (within 2) in the last minute, or null; with `asked`, only one judged with the same lowest landing (refusalKnobs). */
export function recentRefusal(bot: Bot, asked?: { lowestY: number | undefined }): string | null {
  const r = refusals.get(bot);
  if (!bot.entity || !refusalHolds(r, bot.entity.position, Date.now(), asked)) return null;
  return r!.why;
}

export function boatDownEvents(bot: Bot): string[] {
  return [...stateOf(bot).events];
}

/** Whether the bot sits in a boat it steers (for the reflexes and the tests). */
export function ridingBoat(bot: Bot): boolean {
  return stateOf(bot).riding;
}

const GUARDED = new WeakSet<Bot>();
/**
 * While the ride steers, sneak is the dismount key (shift in player_input): a reflex's sneak (the
 * magma sneak, an edge's) would drop the bot out of the boat mid-air. Held back then; the ride's own
 * dismount goes through.
 */
export function guardSneak(bot: Bot): void {
  if (GUARDED.has(bot)) return;
  GUARDED.add(bot);
  const raw = bot.setControlState.bind(bot);
  bot.setControlState = ((control: Parameters<Bot["setControlState"]>[0], state: boolean) => {
    const s = stateOf(bot);
    if (control === "sneak" && state && s.riding && !s.dismounting) return;
    // On magma after a landing: a walk's or a stop's release of sneak (the pathfinder clears all keys) would let the magma burn.
    if (control === "sneak" && !state && s.magmaHold && onMagmaFloor(bot)) return;
    raw(control, state);
  }) as Bot["setControlState"];
}

export function carriedBoat(bot: Bot): string | null {
  const inv = countInventory(bot.inventory.slots);
  return BOAT_ITEMS.find((b) => (inv[b] ?? 0) > 0) ?? null;
}

/** Boats carried (6k: counted in and out by the enderman watcher's trap). */
export function boatCount(bot: Bot): number {
  const inv = countInventory(bot.inventory.slots);
  return BOAT_ITEMS.reduce((n, b) => n + (inv[b] ?? 0), 0);
}

export const isBoatEntity = (e: Entity | undefined): boolean => !!e && /(_boat|_raft)$/.test(e.name ?? "") && !/chest/.test(e.name ?? "");

/** What mineflayer has the bot riding (not in its typings). */
function vehicleOf(bot: Bot): Entity | null {
  return (bot as unknown as { vehicle?: Entity | null }).vehicle ?? null;
}

/** Writes a packet the way mineflayer does (its client's write is not in the typings). */
function send(bot: Bot, name: string, params: Record<string, unknown>): void {
  (bot._client as unknown as { write(name: string, params: unknown): void }).write(name, params);
}

/**
 * Down off an edge in a boat. Finds an edge within reach of a walk with a drop worth it, checks the
 * ride is safe (by sight in the vanilla profile, leaning out over the edge to look), places the boat,
 * gets in, drives off, falls, gets out at the bottom and picks the boat up again. Refuses with the
 * reason when no edge is safe.
 */
export async function boatDown(ctx: ActionContext, options: BoatDownOptions = {}): Promise<BoatDownResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const started = Date.now();
  const minDrop = options.minDrop ?? BOAT_MIN_DROP;
  const maxDistance = Math.min(Math.max(1, options.maxDistance ?? BOAT_SEARCH), 24);
  if (options.toward && (typeof options.toward.x !== "number" || typeof options.toward.z !== "number")) throw new ActionError("invalid_argument", "boatDown: toward wants {x, z} or {x, y, z}");
  const boatName = carriedBoat(bot);
  if (!boatName) throw new ActionError("missing_item", `boatDown needs a boat (${BOAT_ITEMS.slice(0, 3).join(", ")}, ...: overworld wood; there is no crimson or warped boat)`);
  if (vehicleOf(bot)) throw new ActionError("failed", "boatDown: already riding something");
  // In a jump or knocked back a moment (5t run 2: a ghast's fire, 13 calls in 0.1 s all "not standing"): the ground first.
  if (!bot.entity.onGround && !(await waitFor(ctx, () => bot.entity.onGround, 2000, 50))) throw new ActionError("failed", "boatDown: not standing on the ground");
  guardSneak(bot);
  const vanilla = inSightOnly(perceptionOf(bot));
  const view = botView(bot, vanilla);
  const feet = bot.entity.position.floored();
  const edges = findEdges(view, feet, { maxDistance, minDrop });
  if (edges.length === 0) {
    refusals.set(bot, { at: { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z }, until: Date.now() + REFUSAL_MEMORY_MS, why: `no edge with a drop of ${minDrop} or more within ${maxDistance} blocks${vanilla ? " in sight" : ""}`, lowestY: landingFloor(bot, options) });
    throw new ActionError("not_found", `no edge with a drop of ${minDrop} or more within ${maxDistance} blocks${vanilla ? " in sight" : ""}`);
  }
  edges.sort((a, b) => score(a, null, options.toward) - score(b, null, options.toward));
  const reasons: string[] = [];
  const why = (edge: EdgeCandidate, text: string): void => {
    if (reasons.length < 6) reasons.push(`${dirName(edge.dir)} off (${edge.floor.x}, ${edge.floor.y}, ${edge.floor.z}): ${text}`);
  };
  let chosen: { edge: EdgeCandidate; verdict: Extract<DropVerdict, { ok: true }> } | null = null;
  const lowestY = landingFloor(bot, options);
  // 14z: each ride judged named for the lag watch (lag.ts); between them the event loop let run once a slice is out
  // (boatJudgeKnobs), and an interrupted call ends there.
  const judge = (edge: EdgeCandidate): DropVerdict =>
    working("boatDown's ride judged", () => {
      const room = placeable(view, edge.aim);
      if (room) return { ok: false, kind: "blocked", why: room };
      return judgeRide(planFromEdge(edge, view), view, { minDrop, lowestY });
    });
  let sliceFrom = Date.now();
  const sliceOut = (): boolean => boatJudgeKnobs.slices && Date.now() - sliceFrom >= JUDGE_SLICE_MS;
  const letLoopRun = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    throwIfAborted(ctx);
    sliceFrom = Date.now();
  };
  const safe: Array<{ edge: EdgeCandidate; verdict: Extract<DropVerdict, { ok: true }> }> = [];
  for (const edge of edges.slice(0, 80)) {
    if (sliceOut()) await letLoopRun();
    const v = judge(edge);
    if (v.ok) safe.push({ edge, verdict: v });
    else if (v.kind !== "unseen" || !vanilla) why(edge, v.why);
    if (safe.length >= 12) break;
  }
  safe.sort((a, b) => score(a.edge, a.verdict.landing, options.toward) - score(b.edge, b.verdict.landing, options.toward));
  chosen = safe[0] ?? null;
  if (!chosen && vanilla) {
    // Walk to the edges not seen into yet, lean out over each and look down.
    const looked = new Set<string>();
    for (const edge of edges) {
      if (looked.size >= LOOKS) break;
      const k = `${edge.floor.x},${edge.floor.y},${edge.floor.z},${edge.dir.x},${edge.dir.z}`;
      if (looked.has(k)) continue;
      if (sliceOut()) await letLoopRun();
      const v = judge(edge);
      if (v.ok) {
        chosen = { edge, verdict: v };
        break;
      }
      if (v.kind !== "unseen") continue;
      looked.add(k);
      const eye = await leanOutAt(ctx, edge);
      if (!eye) {
        why(edge, "could not get to the edge to look down");
        continue;
      }
      view.addEyes(eye);
      const again = judge(edge);
      note(bot, `looked down ${dirName(edge.dir)} off (${edge.floor.x}, ${edge.floor.y}, ${edge.floor.z}): ${again.ok ? `a drop of ${again.drop} to ${fmt(again.landing)}` : again.why}`);
      if (again.ok) {
        chosen = { edge, verdict: again };
        break;
      }
      why(edge, again.why);
    }
  }
  if (!chosen) {
    const text = reasons.length > 0 ? reasons.join("; ") : `the bottom of every edge found is out of sight`;
    note(bot, `refused: ${text}`);
    refusals.set(bot, { at: { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z }, until: Date.now() + REFUSAL_MEMORY_MS, why: `no safe boat drop here: ${text}`, lowestY });
    throw new ActionError("failed", `no safe boat drop here: ${text}`, { reasons });
  }
  const { edge } = chosen;
  note(bot, `going ${dirName(edge.dir)} off (${edge.floor.x}, ${edge.floor.y}, ${edge.floor.z}): a drop of ${chosen.verdict.drop} to ${fmt(chosen.verdict.landing)}`);
  return descend(ctx, edge, view, { boatName, minDrop, started, unseenNear: chosen.verdict.unseenNear, check: true, lowestY });
}

/**
 * The descent from a given edge (the measurements and the tests): with `check: false` it rides
 * whatever lies below (the lava and fire series); with the check, as boatDown does once it has
 * chosen the edge.
 */
export async function boatDescentFrom(ctx: ActionContext, edge: EdgeCandidate, options: { check?: boolean; minDrop?: number } = {}): Promise<BoatDownResult> {
  const boatName = carriedBoat(ctx.bot);
  if (!boatName) throw new ActionError("missing_item", "boatDescentFrom needs a boat");
  guardSneak(ctx.bot);
  const view = botView(ctx.bot, inSightOnly(perceptionOf(ctx.bot)));
  return descend(ctx, edge, view, { boatName, minDrop: options.minDrop ?? BOAT_MIN_DROP, started: Date.now(), unseenNear: 0, check: options.check ?? true });
}

/** Walks onto the edge block and leans out over it, sneaking, as a player looks down a drop; the eyes from there, or null. */
async function leanOutAt(ctx: ActionContext, edge: EdgeCandidate): Promise<Vec3 | null> {
  const { bot } = ctx;
  const onIt = { x: edge.floor.x, y: edge.floor.y + 1, z: edge.floor.z };
  try {
    await walkTo(ctx, onIt);
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return null;
  }
  const edgeX = edge.floor.x + 0.5 + edge.dir.x * 0.5;
  const edgeZ = edge.floor.z + 0.5 + edge.dir.z * 0.5;
  const out = (): number => (bot.entity.position.x - edgeX) * edge.dir.x + (bot.entity.position.z - edgeZ) * edge.dir.z;
  stopNavigation(bot);
  await bot.look(Math.atan2(-edge.dir.x, -edge.dir.z), -1.2, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    // Sneaking holds the bot on the edge; the eyes go up to 0.3 past it.
    await waitFor(ctx, () => out() > 0.2, 1500, 25);
  } finally {
    bot.setControlState("forward", false);
  }
  await sleep(ctx, 150);
  const eye = eyePosition(bot);
  // Back onto the block's middle, then upright.
  bot.setControlState("back", true);
  try {
    await waitFor(ctx, () => out() < -0.3, 1200, 25);
  } finally {
    bot.setControlState("back", false);
    bot.setControlState("sneak", false);
  }
  return out() > 0.6 ? null : eye;
}

/**
 * On foot to a cell by the edge: no block placed or dug on the way, no jump across, no drop of more
 * than 2. In 5t's run 6 the walk to the edge built 5 cobblestone round the stand and the edge, and the
 * boat's room was gone (three clicks placed nothing).
 */
async function walkTo(ctx: ActionContext, cell: Vec3Like): Promise<void> {
  const { bot } = ctx;
  const p = bot.entity.position;
  if (Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && Math.abs(p.y - cell.y) < 0.6) return;
  const m = bot.pathfinder.movements as unknown as { canDig: boolean; allow1by1towers: boolean; allowParkour: boolean; scafoldingBlocks: number[]; maxDropDown: number };
  const saved = { canDig: m.canDig, towers: m.allow1by1towers, parkour: m.allowParkour, scaffolding: m.scafoldingBlocks, drop: m.maxDropDown };
  m.canDig = false;
  m.allow1by1towers = false;
  m.allowParkour = false;
  m.scafoldingBlocks = [];
  m.maxDropDown = 2;
  try {
    await runGoal(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), 20000, "walk to the edge");
  } finally {
    m.canDig = saved.canDig;
    m.allow1by1towers = saved.towers;
    m.allowParkour = saved.parkour;
    m.scafoldingBlocks = saved.scaffolding;
    m.maxDropDown = saved.drop;
  }
  await waitFor(ctx, () => bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01, 1500, 50);
}

async function descend(ctx: ActionContext, edge: EdgeCandidate, view: DropView & { addEyes(eye: Vec3): void }, o: { boatName: string; minDrop: number; started: number; unseenNear: number; check: boolean; lowestY?: number }): Promise<BoatDownResult> {
  const { bot } = ctx;
  await walkTo(ctx, edge.stand);
  stopNavigation(bot);
  if (bot.getControlState("sneak")) bot.setControlState("sneak", false);
  // Upright on the server too before the aim: the server places the boat by its own ray from the
  // eyes it knows, and mineflayer's eye height is the one the server last sent (measured: aimed from
  // a sneak's eyes 1.27 up while the server had the bot standing, its ray passed the edge, 3 of 31).
  await waitFor(ctx, () => Math.abs(((bot.entity as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62) - 1.62) < 0.01, 1500, 25);
  const healthBefore = bot.health;
  const boatsBefore = boatCount(bot);
  // The aim: along the way off, at the bot's own line across it, so the boat's yaw is straight.
  // The edge's aim; the boat's yaw is the look from where the bot stands, and the ride turns it to the way off first where that is off by more than a few degrees.
  const aim = new Vec3(edge.aim.x, edge.aim.y, edge.aim.z);
  const room = placeable(view, aim);
  if (room) throw new ActionError("failed", `boatDown: ${room}`);
  await clearOfBoat(ctx, aim);
  const boat = await placeBoat(ctx, edge, aim, o.boatName);
  let mounted = false;
  let stopMagma: (() => void) | null = null;
  // 11o: the hold on the boat's top this descent may set is its own while it runs (its finally lets go of it).
  const st = stateOf(bot);
  st.holders++;
  try {
    // The ride from where the server put it, at the yaw it was placed with.
    const startYaw = toNotchianYaw(bot.entity.yaw);
    const start = { x: boat.position.x, y: boat.position.y, z: boat.position.z, yaw: startYaw };
    const plan = planFromEdge(edge, view, start);
    const verdict = judgeRide(plan, view, { minDrop: o.minDrop, lowestY: o.lowestY });
    if (o.check && !verdict.ok) throw new ActionError("failed", `boatDown: from where the boat stands, ${verdict.why}`);
    await mount(ctx, boat);
    mounted = true;
    const ride = await rideOff(ctx, boat, { ...start, driveYaw: edge.driveYaw });
    mounted = false;
    if (ride.outcome !== "out") await getOut(ctx, boat, ride.state);
    stopMagma = sneakOnMagma(bot);
    if (ride.outcome === "blocked" || ride.outcome === "stopped") throw new ActionError("failed", `boatDown: ${ride.outcome === "blocked" ? "the boat did not get off the edge" : "stopped before the boat left the edge"}; got out again`);
    if (ride.outcome === "out") note(bot, `out of the boat at ${fmt(ride.state)} before it came to rest: the server took the bot out (the boat ${bot.entities[boat.id] ? "is still there" : "is gone"})`);
    const landedAt = { x: ride.state.x, y: ride.state.y, z: ride.state.z };
    // From where the boat stood settled on the edge (the plan's drop is from there).
    const settledY = plan.landing ? plan.landing.y + plan.drop : start.y;
    const height = Math.round((settledY - ride.state.y) * 100) / 100;
    note(bot, `landed at ${fmt(landedAt)} after ${height} blocks, health ${round1(healthBefore)} -> ${round1(bot.health)}${ride.corrections ? `, ${ride.corrections} corrections from the server` : ""}`);
    throwIfAborted(ctx);
    const back = await breakAndPickUp(ctx, boat, boatsBefore);
    if (!back) boatBackOrLeft(bot, boat, boatsBefore, "not picked up after the landing");
    // Out of it before it left the edge (5t run 5: the boat gone at the edge, a blaze's shot or fire): no descent.
    if (ride.outcome === "out" && height < 1) {
      throw new ActionError("failed", `boatDown: the boat broke on the edge before it went off (a shot, or fire where it stood); nothing down, the boat ${back ? "picked up again" : "lost"}`);
    }
    // Not left standing on magma: off it to the nearest floor that is not, sneaking on the way.
    if (onMagmaFloor(bot)) await offMagma(ctx);
    const result: BoatDownResult = {
      descended: true,
      edge: edge.floor,
      direction: dirName(edge.dir),
      landedAt: roundPos(landedAt),
      position: roundPos(bot.entity.position),
      height,
      healthBefore: round1(healthBefore),
      healthAfter: round1(bot.health),
      boatBack: back,
      boatsLeft: boatCount(bot),
      seconds: Math.round((Date.now() - o.started) / 100) / 10,
      ...(o.unseenNear > 0 ? { unseenNearLanding: o.unseenNear } : {}),
      ...(ride.outcome === "out" ? { thrownOut: true } : {}),
      ...(back ? {} : { note: ride.outcome === "out" ? `out of the boat at ${fmt(landedAt)} before it came to rest (it broke or burned)` : `the boat was not picked up again: it lies near ${fmt(landedAt)}` })
    };
    note(bot, `done: ${height} down, boat ${back ? "back" : "left there"}`);
    return result;
  } catch (error) {
    // Out of the boat and the boat back, whatever went wrong before the fall.
    if (mounted || vehicleOf(bot)?.id === boat.id) await getOut(ctx, boat, null).catch(() => undefined);
    if (bot.entities[boat.id] && !ctx.signal.aborted) await breakAndPickUp(ctx, boat, boatsBefore).catch(() => undefined);
    // 13f: what the descent's end left (cut, or not picked up), fetched when it is safe (boatBack.ts).
    boatBackOrLeft(bot, boat, boatsBefore, ctx.signal.aborted ? "the descent cut" : "the descent failed");
    throw error;
  } finally {
    stopMagma?.();
    releaseFromBoat(bot);
    st.holders = Math.max(0, st.holders - 1);
  }
}

/**
 * Not standing in the boat's room: the server refuses a boat placed into its placer (in 5t's first
 * n5 run, from on the edge block: "the server placed no boat"). A step back from the aim, sneaking (it
 * keeps the bot on its floor), upright again after.
 */
async function clearOfBoat(ctx: ActionContext, aim: Vec3): Promise<void> {
  const { bot } = ctx;
  const clear = (): boolean => !boatIntoPlayer(aim, { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z }, 0.08);
  if (clear()) return;
  const p = bot.entity.position;
  await bot.look(Math.atan2(-(aim.x - p.x), -(aim.z - p.z)), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("back", true);
  try {
    await waitFor(ctx, clear, 1500, 25);
  } finally {
    bot.setControlState("back", false);
    bot.setControlState("sneak", false);
  }
  await waitFor(ctx, () => Math.abs(((bot.entity as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62) - 1.62) < 0.01, 1500, 25);
  if (!clear()) throw new ActionError("failed", `boatDown: no room to stand clear of the boat's place at ${fmt(aim)} (a boat cannot be placed into the one who places it)`);
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
const toNotchianYaw = (yaw: number): number => ((Math.PI - yaw) * 180) / Math.PI;

/** As a player places a boat: the edge block's top in sight within reach, looked at, right click (use_item_on, then use_item). 6k: also the enderman watcher's trap (only `edge.floor` is read). */
export async function placeBoat(ctx: ActionContext, edge: Pick<EdgeCandidate, "floor">, aim: Vec3, boatName: string, clicks = 3): Promise<Entity> {
  const { bot } = ctx;
  return ctx.hand.run(async () => {
    await equipUnlocked(ctx, boatName);
    const floor = new Vec3(edge.floor.x, edge.floor.y, edge.floor.z);
    const known = new Set(Object.values(bot.entities).filter((e) => isBoatEntity(e)).map((e) => e.id));
    const before = boatCount(bot);
    // A click that places nothing is clicked again, as a player would, looked anew (5t run 3: one of
    // the first n5 clicks on the fixed tree placed nothing, the bot amid soul fire and a ghast's shots).
    for (let attempt = 1; attempt <= clicks; attempt++) {
      await bot.lookAt(aim, true);
      // The server's ray from the eyes must meet the edge block's top at the aim (a player's crosshair).
      const sight = faceSight(bot.world, eyePosition(bot), floor, new Vec3(0, 1, 0));
      if ("why" in sight) throw new ActionError("cannot_place", `cannot place the boat on ${bot.blockAt(floor)?.name ?? "the edge block"} at ${fmt(floor)}: ${sight.why}`);
      const eye = eyePosition(bot);
      if (eye.distanceTo(aim) > BLOCK_INTERACTION_RANGE) throw new ActionError("cannot_place", `the edge's top at ${fmt(aim)} is ${eye.distanceTo(aim).toFixed(1)} from the eyes, beyond a player's ${BLOCK_INTERACTION_RANGE}`);
      if (boatIntoPlayer(aim, bot.entity.position, 0.02)) throw new ActionError("failed", `boatDown: standing in the boat's place at ${fmt(aim)}`);
      // Its room as it is now (a block may have come since the plan: a reflex's wall, a walk's block).
      const room = placeable(botView(bot, false), aim);
      if (room) throw new ActionError("failed", `boatDown: ${room}`);
      await sleep(ctx, attempt === 1 ? 100 : 300);
      const spawned = new Promise<Entity | null>((resolve) => {
        const timer = setTimeout(() => {
          bot.removeListener("entitySpawn", onSpawn);
          resolve(null);
        }, 1500);
        const onSpawn = (e: Entity): void => {
          if (!isBoatEntity(e) || e.position.distanceTo(aim) > 1.5) return;
          clearTimeout(timer);
          bot.removeListener("entitySpawn", onSpawn);
          resolve(e);
        };
        bot.on("entitySpawn", onSpawn);
      });
      const cursor = aim.minus(floor);
      bot.swingArm("right");
      send(bot, "block_place", { location: floor, direction: 1, hand: 0, cursorX: cursor.x, cursorY: cursor.y, cursorZ: cursor.z, insideBlock: false, sequence: 0, worldBorderHit: false });
      // use_item with the look (a boat's use is at once: nothing to release after it).
      bot.activateItem();
      bot.usingHeldItem = false;
      let boat = await spawned;
      // Used up but not seen where it was aimed: a new boat anywhere near.
      if (!boat && boatCount(bot) < before) boat = Object.values(bot.entities).find((e) => isBoatEntity(e) && !known.has(e.id) && e.position.distanceTo(aim) < 6) ?? null;
      if (boat) {
        note(bot, `placed ${boatName} at ${fmt(boat.position)}${attempt > 1 ? ` (click ${attempt})` : ""}`);
        return boat;
      }
      note(bot, `click ${attempt} at ${fmt(aim)} placed no boat (eyes ${fmt(eyePosition(bot))}, ${lookOf(bot)}, ${bot.blockAt(aim.floored())?.name ?? "?"} at the aim)`);
    }
    const near = Object.values(bot.entities).filter((e) => isBoatEntity(e) && e.position.distanceTo(aim) < 8).map((e) => `${e.name} at ${fmt(e.position)}`);
    throw new ActionError("failed", `boatDown: the server placed no boat at ${fmt(aim)} in ${clicks} click${clicks === 1 ? "" : "s"} (holding ${bot.heldItem?.name ?? "nothing"}, eyes ${fmt(eyePosition(bot))}, ${lookOf(bot)}${near.length ? `; boats near: ${near.join(", ")}` : ""})`);
  });
}

const lookOf = (bot: Bot): string => `yaw ${toNotchianYaw(bot.entity.yaw).toFixed(1)}, pitch ${((-bot.entity.pitch * 180) / Math.PI).toFixed(1)}`;

/** A click on the boat (interact at, then interact), its box in sight within 3, not sneaking. 7m: also the boat on the water's. */
export async function mount(ctx: ActionContext, boat: Entity): Promise<void> {
  const { bot } = ctx;
  const reach = entityInReach(bot, boat);
  if (!reach.ok) throw new ActionError("unreachable", `cannot get into the boat: ${reach.why}`);
  if (bot.getControlState("sneak")) bot.setControlState("sneak", false);
  await bot.lookAt(reach.point, true);
  await sleep(ctx, 60);
  const mounted = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      bot._client.removeListener("set_passengers", onPassengers);
      resolve(false);
    }, 2500);
    const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
      if (packet.entityId !== boat.id || !packet.passengers.includes(bot.entity.id)) return;
      clearTimeout(timer);
      bot._client.removeListener("set_passengers", onPassengers);
      resolve(true);
    };
    bot._client.on("set_passengers", onPassengers);
  });
  const rel = reach.point.minus(boat.position);
  send(bot, "use_entity", { target: boat.id, mouse: 2, x: rel.x, y: rel.y, z: rel.z, hand: 0, sneaking: false });
  send(bot, "use_entity", { target: boat.id, mouse: 0, hand: 0, sneaking: false });
  if (!(await mounted)) throw new ActionError("failed", "boatDown: could not get into the boat");
}

interface RideOutcome {
  /** landed: at rest on the ground; out: the server took the bot out of the boat (it broke or burned) before. */
  outcome: "landed" | "blocked" | "stopped" | "out";
  state: BoatState;
  ticks: number;
  corrections: number;
}

/**
 * The ride, as the vanilla client steers a boat: each tick the boat's own physics (boatPhysics.ts)
 * with forward held until it is in the air, and the packets a vanilla client sends. Once the boat is
 * in the air it rides to the ground whatever else happens: a stop then would leave it hanging there.
 */
async function rideOff(ctx: ActionContext, boat: Entity, start: { x: number; y: number; z: number; yaw: number; driveYaw?: number }): Promise<RideOutcome> {
  const { bot } = ctx;
  const st = stateOf(bot);
  const world = boatWorldOf(botView(bot, false));
  let s: BoatState = { ...start, vx: 0, vy: 0, vz: 0, turnRate: 0, onGround: true, status: "on_land" };
  // Settled onto what it stands on first, as the plan does (a boat placed on soul sand's outline sinks 0.125).
  for (let i = 0; i < 15; i++) {
    const settled = boatTick(s, NO_INPUT, world);
    if (settled.unknown) break;
    if (settled.onGround || Math.abs(settled.y - s.y) < 1e-9) {
      s = { ...settled, vx: 0, vy: 0, vz: 0, onGround: true, status: "on_land" };
      break;
    }
    if (start.y - settled.y > 0.6) break;
    s = settled;
  }
  let corrections = 0;
  const onCorrection = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    s = { ...s, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0 };
  };
  bot._client.on("vehicle_move", onCorrection);
  // Out of the boat by the server's doing (the boat broke or burned): its teleport, or the passengers without the bot.
  let thrownOut = false;
  const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
    if (packet.entityId === boat.id && !packet.passengers.includes(bot.entity.id)) thrownOut = true;
  };
  const onForced = (): void => {
    thrownOut = true;
  };
  bot._client.on("set_passengers", onPassengers);
  bot.on("forcedMove", onForced);
  st.riding = true;
  stopNavigation(bot);
  const pitch = 30;
  let lastKeys = "";
  const keys = (input: BoatInput): void => {
    const k = `${input.forward ? "f" : ""}${input.left ? "l" : ""}${input.right ? "r" : ""}`;
    if (k === lastKeys) return;
    lastKeys = k;
    send(bot, "player_input", { inputs: { forward: input.forward, backward: input.back, left: input.left, right: input.right, jump: false, shift: false, sprint: false } });
  };
  let control: RideControl = { phase: start.driveYaw === undefined ? "drive" : "turn", ticks: 0 };
  let driveTicks = 0;
  let still = 0;
  let tick = 0;
  let outcome: RideOutcome["outcome"] = "stopped";
  const t0 = performance.now();
  try {
    for (;;) {
      // A tick every 50 ms; after a stall at most CATCH_UP at once.
      const due = Math.floor((performance.now() - t0) / TICK_MS);
      if (due <= tick) {
        await new Promise((r) => setTimeout(r, Math.max(1, t0 + (tick + 1) * TICK_MS - performance.now())));
        continue;
      }
      if (due - tick > CATCH_UP) tick = due - CATCH_UP;
      tick++;
      if (thrownOut || !bot.entities[boat.id]) {
        outcome = "out";
        break;
      }
      // Stopped from outside: only while the boat is still on its ledge.
      if (control.phase !== "fall" && ctx.signal.aborted) break;
      const step = rideKeys(s, control, start.driveYaw ?? null);
      const next = boatTick(s, step.input, world);
      if (next.unknown) {
        // A chunk not loaded under the boat: wait for it, as the client would stand still.
        continue;
      }
      control = step.control;
      keys(step.input);
      s = next;
      // The paddles as the game sets them: the left one for forward or a turn right, the right one for forward or a turn left.
      send(bot, "steer_boat", { leftPaddle: (step.input.right && !step.input.left) || step.input.forward, rightPaddle: (step.input.left && !step.input.right) || step.input.forward });
      send(bot, "look", { yaw: s.yaw, pitch, flags: { onGround: false, hasHorizontalCollision: false } });
      send(bot, "vehicle_move", { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, onGround: s.onGround });
      // The rider and the boat where the client has them, for whatever reads the bot's position meanwhile.
      bot.entity.position.set(s.x, s.y + RIDER_DY, s.z);
      bot.entity.velocity.set(s.vx, s.vy, s.vz);
      bot.entity.onGround = false;
      boat.position.set(s.x, s.y, s.z);
      if (control.phase !== "fall") {
        if (control.phase === "drive") driveTicks++;
        if (s.status === "in_air") {
          control = { phase: "fall", ticks: 0 };
          keys(NO_INPUT);
        } else if (driveTicks >= MAX_DRIVE_TICKS) {
          outcome = "blocked";
          break;
        }
        continue;
      }
      if (s.onGround) {
        still = Math.hypot(s.vx, s.vz) < 0.003 ? still + 1 : 0;
        if (still >= 3) {
          outcome = "landed";
          break;
        }
      }
    }
  } finally {
    keys(NO_INPUT);
    bot._client.removeListener("vehicle_move", onCorrection);
    bot._client.removeListener("set_passengers", onPassengers);
    bot.removeListener("forcedMove", onForced);
    if (outcome === "out") {
      st.riding = false;
      (bot as unknown as { vehicle: Entity | null }).vehicle = null;
    }
  }
  return { outcome, state: s, ticks: tick, corrections };
}

/**
 * Out of the boat: the sneak key, as a player gets out; the server puts the bot beside the boat (or
 * on it) and teleports it there, which also restarts mineflayer's physics. mineflayer's own state
 * keeps the vehicle (its set_passengers handler looks for the bot among the new passengers only), so
 * it is cleared here. Sneak is kept when it stands on magma.
 */
export async function getOut(ctx: ActionContext, boat: Entity, rest: BoatState | null): Promise<void> {
  const { bot } = ctx;
  const st = stateOf(bot);
  // On magma the bot stays sneaking as it steps out (magma does not harm a sneaking player): the
  // server lets go of the shift key with the dismount, so it is pressed again the moment it is out
  // (measured without: 1 health lost in 3 of 4 landings on magma).
  const keepSneak = rest !== null && magmaUnder(bot, rest);
  const out = new Promise<boolean>((resolve) => {
    const finish = (ok: boolean): void => {
      clearTimeout(timer);
      bot._client.removeListener("set_passengers", onPassengers);
      bot.removeListener("forcedMove", onForced);
      if (ok && keepSneak) send(bot, "player_input", { inputs: { forward: false, backward: false, left: false, right: false, jump: false, shift: true, sprint: false } });
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 2500);
    const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
      if (packet.entityId === boat.id && !packet.passengers.includes(bot.entity.id)) finish(true);
    };
    const onForced = (): void => finish(true);
    bot._client.on("set_passengers", onPassengers);
    bot.on("forcedMove", onForced);
  });
  st.dismounting = true;
  try {
    bot.setControlState("sneak", true);
    const ok = await out;
    st.riding = false;
    (bot as unknown as { vehicle: Entity | null }).vehicle = null;
    if (!ok) throw new ActionError("failed", "boatDown: the server did not let the bot out of the boat");
    await new Promise((r) => setTimeout(r, 100));
    // Let out onto the boat's top (no room beside it): a vanilla client stands on a boat, mineflayer's
    // physics knows no entity to stand on and lets the bot sink into it while the server puts it back
    // (5t run 6: 2.4 s of it). Held still there until the boat is broken (holdOnBoat).
    const p = bot.entity.position;
    if (bot.entities[boat.id] && Math.abs(p.x - boat.position.x) < BOAT_WIDTH / 2 + 0.3 && Math.abs(p.z - boat.position.z) < BOAT_WIDTH / 2 + 0.3 && p.y >= boat.position.y + BOAT_HEIGHT - 0.15) {
      bot.physicsEnabled = false;
      st.onBoat = true;
      st.boatId = boat.id;
      note(bot, `let out onto the boat's top at ${fmt(p)}: held there until it is broken`);
    }
  } finally {
    st.dismounting = false;
    st.riding = false;
    if (!keepSneak) bot.setControlState("sneak", false);
  }
  if (rest) await waitFor(ctx, () => bot.entity.onGround, 1500, 25).catch(() => null);
}

/** Off a magma floor to the nearest cell within 6 that has a floor of something else, no lava or fire beside it, and room for the body. */
async function offMagma(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const vanilla = inSightOnly(perceptionOf(bot));
  const name = (x: number, y: number, z: number): string => bot.blockAt(new Vec3(x, y, z))?.name ?? "unknown";
  const open = (x: number, y: number, z: number): boolean => {
    const b = bot.blockAt(new Vec3(x, y, z)) as unknown as { shapes?: number[][]; name: string } | null;
    return !!b && (b.shapes?.length ?? 0) === 0 && !BURNS.has(b.name) && !WATER.has(b.name);
  };
  const cells: Array<{ x: number; y: number; z: number; d: number }> = [];
  for (let dx = -6; dx <= 6; dx++) {
    for (let dz = -6; dz <= 6; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const x = feet.x + dx;
        const y = feet.y + dy;
        const z = feet.z + dz;
        const floor = bot.blockAt(new Vec3(x, y - 1, z)) as unknown as ViewBlock | null;
        if (!isFullCube(floor) || floor!.name === "magma_block" || BURNS.has(floor!.name) || !open(x, y, z) || !open(x, y + 1, z)) continue;
        let hot = false;
        for (let ax = -1; ax <= 1 && !hot; ax++) for (let az = -1; az <= 1 && !hot; az++) for (let ay = -1; ay <= 1 && !hot; ay++) hot = BURNS.has(name(x + ax, y + ay, z + az));
        if (hot || (vanilla && !blockInSight(bot, { x, y: y - 1, z }))) continue;
        cells.push({ x, y, z, d: Math.hypot(dx, dy, dz) });
      }
    }
  }
  cells.sort((a, b) => a.d - b.d);
  const to = cells[0];
  if (!to) {
    note(bot, "on magma with no floor of anything else within 6: left sneaking (magma does not harm a sneaking player)");
    return;
  }
  const hold = sneakOnMagma(bot);
  try {
    await runGoal(ctx, new goals.GoalBlock(to.x, to.y, to.z), 8000, "off the magma").catch((e: unknown) => {
      if (e instanceof ActionError && e.code === "aborted") throw e;
    });
  } finally {
    hold();
    if (!onMagmaFloor(bot)) bot.setControlState("sneak", false);
  }
  note(bot, onMagmaFloor(bot) ? "still on magma after the walk off it: left sneaking" : `off the magma to (${to.x}, ${to.y}, ${to.z})`);
}

/** Physics back on after standing on the boat's top (the boat broken, or the descent ended). */
export function releaseFromBoat(bot: Bot): void {
  const st = stateOf(bot);
  if (!st.onBoat) return;
  st.onBoat = false;
  st.boatId = null;
  bot.physicsEnabled = true;
}

/**
 * 11o: within a boat call that may hold the bot on a boat's top (rowTo, the descent): counted while it runs, so that a hold
 * that outlives it is known as no one's (strandedOnBoat).
 */
export async function holdingBoat<T>(bot: Bot, work: () => Promise<T>): Promise<T> {
  const st = stateOf(bot);
  st.holders++;
  try {
    return await work();
  } finally {
    st.holders = Math.max(0, st.holders - 1);
  }
}

/**
 * 11o (z11b-s4, the line 6decd04): the hold on a boat's top that no boat call owns any more: physics off (`onBoat`) with no
 * rowTo or descent under way (the call that set it was cut before it broke the boat). The boat under the feet (null when
 * it is gone: broken by a hit, burned, drifted off), or null when there is no such hold.
 */
export function strandedOnBoat(bot: Bot): { boat: Entity | null } | null {
  const st = stateOf(bot);
  if (!st.onBoat || st.holders > 0) return null;
  const boat = st.boatId !== null ? bot.entities[st.boatId] : undefined;
  return { boat: boat && isBoatEntity(boat) ? boat : null };
}

/**
 * 11o: off a boat's top a hold was left on (z11b-s4: goTo's boat across was cut by free_head right after the server set the
 * bot on the boat's top; the physics stayed off and the bot hovered there 38 min until it drowned). As a player standing
 * on a boat hits it: the boat under the feet broken (breakBoat, which lets the physics on), the bot down into the water
 * with its drop; the boat gone already: the physics on at once. What it did, for the reflex's line.
 */
export async function offBoatTop(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const stranded = strandedOnBoat(bot);
  if (!stranded) return "not held on a boat's top";
  const at = fmt(bot.entity.position);
  if (!stranded.boat) {
    releaseFromBoat(bot);
    return `held on a boat's top at ${at} with the boat gone: physics on again`;
  }
  const before = boatCount(bot);
  const broken = await breakBoat(ctx, stranded.boat);
  // breakBoat lets go after its hits, broken or not.
  releaseFromBoat(bot);
  if (!broken) {
    leaveBoatBehind(bot, { boat: stranded.boat, at: stranded.boat.position, why: "it did not break from its top" });
    return `held on the boat's top at ${at}: the boat did not break (physics on again, the boat still under the feet)`;
  }
  const back = await waitFor(ctx, () => boatCount(bot) > before, 1500, 50);
  if (!back) leaveBoatBehind(bot, { at: broken.where, why: "its drop not taken at once" });
  return `held on the boat's top at ${at}: broke the boat under the feet, physics on again${back ? ", the boat back" : `, its drop left near ${fmt(broken.where)}`}`;
}

/** A magma block under the boat where it rests. */
function magmaUnder(bot: Bot, rest: Vec3Like): boolean {
  const h = BOAT_WIDTH / 2;
  const y = Math.floor(rest.y - 0.001);
  for (let x = Math.floor(rest.x - h); x <= Math.floor(rest.x + h - 1e-7); x++) {
    for (let z = Math.floor(rest.z - h); z <= Math.floor(rest.z + h - 1e-7); z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "magma_block") return true;
  }
  return false;
}

const onMagmaFloor = (bot: Bot): boolean => bot.blockAt(bot.entity.position.offset(0, -0.2, 0).floored())?.name === "magma_block";

/**
 * After a landing on magma: sneaking while the bot stands on it (magma does not harm a sneaking
 * player; measured: 1 to 2 health lost in the seconds after a landing without), held through the
 * boat's breaking and the walk to its drop, let go once off it. Returns the stop.
 */
function sneakOnMagma(bot: Bot): () => void {
  let held = bot.getControlState("sneak");
  const st = stateOf(bot);
  st.magmaHold = true;
  const onTick = (): void => {
    const magma = onMagmaFloor(bot);
    if (magma && (!held || !bot.getControlState("sneak"))) {
      held = true;
      // The dismount's own shift press ended on the server with it: sneak pressed anew.
      if (bot.getControlState("sneak")) bot.setControlState("sneak", false);
      bot.setControlState("sneak", true);
    } else if (!magma && held && bot.entity.onGround) {
      held = false;
      bot.setControlState("sneak", false);
    }
  };
  bot.on("physicsTick", onTick);
  onTick();
  return () => {
    bot.removeListener("physicsTick", onTick);
    st.magmaHold = false;
  };
}

// ---- 13f: the boats a ride left behind -----------------------------------------------------------

/**
 * 13f, the owner's word (2026-11-28, translated: "after boat rides the boat should be picked up out of the
 * water again"): what a ride (goTo's crossing, the flight's, the descent's landing) left behind, to fetch when it is safe
 * (boatBack.ts): the boat itself (not broken: the take-back cut, its hits that did not break it) or its drop (broken, the
 * item not picked up). `at`: where it was last known.
 */
export interface LeftBoat {
  kind: "boat" | "drop";
  /** The boat's entity id (kind boat). */
  id: number | null;
  at: Vec3;
  why: string;
  since: number;
  /** The last reason the fetch held back, said once. */
  held?: string;
  /** The fetches tried that did not bring it back. */
  tries?: number;
}

const leftBoats = new WeakMap<Bot, LeftBoat[]>();

/** The boats and boat drops left behind, still to fetch. */
export function boatsLeftBehind(bot: Bot): LeftBoat[] {
  let list = leftBoats.get(bot);
  if (!list) leftBoats.set(bot, (list = []));
  return list;
}

/** A boat item's drop: an item entity whose stack is a boat or a raft. */
export function isBoatDrop(entity: Entity | undefined): boolean {
  if (!entity || entity.name !== "item") return false;
  const item = (entity as unknown as { getDroppedItem?: () => { name?: string } | null }).getDroppedItem?.();
  return !!item?.name && /_(boat|raft)$/.test(item.name);
}

/** 13f: the boat (or its drop) a ride left behind noted, for the trace too; one entry a boat. */
export function leaveBoatBehind(bot: Bot, left: { boat?: Entity | null; at: Vec3Like; why: string }): void {
  const list = boatsLeftBehind(bot);
  const boat = left.boat && bot.entities[left.boat.id] && isBoatEntity(left.boat) ? left.boat : null;
  const at = boat ? boat.position.clone() : new Vec3(left.at.x, left.at.y, left.at.z);
  if (boat ? list.some((l) => l.id === boat.id) : list.some((l) => l.kind === "drop" && l.at.distanceTo(at) < 2)) return;
  list.push({ kind: boat ? "boat" : "drop", id: boat ? boat.id : null, at, why: left.why, since: Date.now() });
  note(bot, `left ${boat ? "the boat" : "the boat's drop"} at ${fmt(at)} (${left.why}): fetched again when it is safe`);
}

/** 13f: a ride's end: the boat back, or what was left behind noted (the boat if it is still there, else its drop). */
export function boatBackOrLeft(bot: Bot, boat: Entity, boatsBefore: number, why: string): boolean {
  if (boatCount(bot) >= boatsBefore) return true;
  leaveBoatBehind(bot, { boat: bot.entities[boat.id] ? boat : null, at: boat.position, why });
  return false;
}

/** 13f: what boatBack.ts may say and forget. */
export function noteBoatBack(bot: Bot, what: string): void {
  note(bot, what);
}

/** down1: what dropBoat.ts did for a way down (a boat crafted, or why none), as the "boat_down" event. */
export function noteBoatDown(bot: Bot, what: string): void {
  note(bot, what);
}

/** Hits the boat until it breaks (each hit at full charge, the best weapon carried), then walks onto its drop. 6k: also after the enderman watcher's trap. */
export async function breakAndPickUp(ctx: ActionContext, boat: Entity, boatsBefore: number): Promise<boolean> {
  const { bot } = ctx;
  const broken = await breakBoat(ctx, boat);
  if (!broken) return false;
  await waitFor(ctx, () => bot.entity.onGround, 1500, 25);
  await pickUpNewDrops(ctx, broken.where, broken.known);
  const back = boatCount(bot) >= boatsBefore;
  if (!back) note(bot, `the boat's drop was not picked up near ${fmt(broken.where)}`);
  return back;
}

/**
 * Hits the boat until it breaks, each hit at full charge with the best weapon carried, and lets the bot
 * off its top (physics back on). Where it was and the item entities known before, or null when it did not
 * break. 7m: no wooden or golden pickaxe (2 a hit at full charge, 20 of the boat's 40, and the boat heals
 * 1 a tick: 18 ticks between hits never break it); the fist then (10 a hit every 6 ticks: the ninth).
 * 16u: a sword's hit with a mob to spare in its sweep's reach off the ground (boatSweep.ts).
 */
export async function breakBoat(ctx: ActionContext, boat: Entity): Promise<{ where: Vec3; known: Set<number> } | null> {
  const { bot } = ctx;
  const known = itemEntityIds(bot);
  const where = boat.position.clone();
  const weapon = chooseWeapon(bot) ?? ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "stone_pickaxe"].find((p) => findCarried(bot, p)) ?? null;
  // 7m: the fist at full charge every 5 ticks (+10 a hit, the boat heals 5 meanwhile: the eighth or ninth
  // breaks it); measured on the water, 12 hits paced 360 ms (7 ticks) did not. A slow tool in the hand
  // (a pickaxe, a shovel: its charge is 17 ticks) is put away first, the hit then is the fist's.
  const pause = !weapon ? 260 : weapon.endsWith("_axe") ? 1100 : weapon.endsWith("_pickaxe") ? 900 : 650;
  await ctx.hand.run(async () => {
    if (weapon) await equipUnlocked(ctx, weapon);
    else if (/_(pickaxe|shovel|hoe|axe)$/.test(bot.heldItem?.name ?? "")) await bot.unequip("hand").catch(() => undefined);
    await sleep(ctx, pause);
    for (let hit = 0; hit < (weapon ? 12 : 24) && bot.entities[boat.id]; hit++) {
      let reach = entityInReach(bot, boat);
      if (!reach.ok) {
        await runGoal(ctx, new goals.GoalNear(boat.position.x, boat.position.y, boat.position.z, 1), 6000, "walk to the boat").catch((e: unknown) => {
          if (e instanceof ActionError && e.code === "aborted") throw e;
        });
        reach = entityInReach(bot, boat);
        if (!reach.ok) break;
      }
      await bot.lookAt(reach.point, true);
      await sleep(ctx, 60);
      // 16u (boatSweep.ts, docs/phases/16u.md): a sword's hit beside a mob to spare is made off the ground (5j's strike), no
      // sweep; no jump to be had, no hit: the boat is left (fetched later when it is safe).
      if (boatSweepSpares(bot, boat, weapon)) {
        if (!(await hitOffGround(ctx, boat))) break;
      } else bot.attack(boat);
      await waitFor(ctx, () => !bot.entities[boat.id], pause, 25);
    }
  });
  releaseFromBoat(bot);
  if (bot.entities[boat.id]) {
    note(bot, `could not break the boat at ${fmt(where)}`);
    return null;
  }
  return { where, known };
}
