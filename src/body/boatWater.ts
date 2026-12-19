// The boat on the water (7m). z1t-s3 (2026-11-22, the line de4fbd6) began in a frozen sea with little
// land and wood: the bot made a spruce boat at 5.4 min and never used it, swam for eight minutes, and at
// night a drowned killed it against an iceberg it could not climb (docs/phases/7m.md). A player there puts
// the boat on the water and rows: a boat makes 8 blocks a second on still water (0.04 a tick forward,
// 0.9 kept a tick: 0.4 a tick), a drowned swims a fraction of that, and the rider's eyes are out of the
// water the whole way.
//
// How (the client's part, as boatDrop.ts rides a boat off an edge; boatPhysics.ts the boat's ticks, now
// with the water's statuses): the boat placed as a player places it on water (the item used looking at
// the water's surface within reach: the server's ray meets the fluid there and sets the boat at the
// point), the click on it to get in (boatDrop's mount), then each tick the boat's physics and what a
// vanilla client sends (`steer_boat`, the look, `vehicle_move`, `player_input` when the keys change),
// steered along a way planned over the water's surface (boatRoute: columns where the boat's box floats
// clear of every block, none over a bubble column, which would pull the boat down and throw the rider
// out), forward held while the heading is near the way's next point, A or D to turn. At the end it is
// driven against the bank it gets out onto, the look turned to the land, and the sneak key pressed: the
// server sets the rider on the land beside the boat where the land's floor is level with the boat
// (a bank at the water's surface), else on the boat's top (any higher bank). From the land the boat is
// broken and its drop taken where it floats beside; from the boat's top the boat is broken under the
// feet, the bot drops into the water with the drop, and climbs out (swim.ts outOfWater: up a bank one
// high, or a carried block set as a step against a higher one).
// mon1 (docs/phases/mon1.md; monument.ts monumentKnobs): a way's end in an ocean monument's zone (its guardians' 16, its elder
// guardians' 50, whose Mining Fatigue reaches a rider) is moved out to its edge on the side the boat comes from, and a ride cut
// in it rides out before the bot gets out (`endOut`); the way goes round the zone, corner by corner (`boatRound`).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { goals } from "mineflayer-pathfinder";
import type { Vec3Like } from "../core/worldState";
import { holdsWater, waterTop } from "./breathing";
import { BOAT_HEIGHT, BOAT_WIDTH, boatMedium, boatTick, yawDiff, yawToward, NO_INPUT, type BoatInput, type BoatState, type BoatWorld } from "./boatPhysics";
import { RIDER_DY, boatBackOrLeft, boatCount, boatsLeftBehind, breakBoat, carriedBoat, guardSneak, holdingBoat, isBoatEntity, mount, stateOf } from "./boatDrop";
import { pickUpNewDrops } from "./blocks";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { runGoal, stopNavigation } from "./nav";
import { eyePosition } from "./sight";
import { BLOCK_INTERACTION_RANGE, entityInReach } from "./vanilla";
import { inside, monumentKnobs, outToEdge, wayRound, zoneNear, type Box } from "./monument";

type BlockAt = (p: Vec3) => Block | null;

/** goTo takes a carried boat across open water at least this long (the swim is quicker over less: the boat costs about 4 s to set, get into, out of and take back). */
export const BOAT_ACROSS_FROM = 16;
/** The flight from drowned takes the boat when the land the swim would make for is further than this, or there is none. */
export const BOAT_FLIGHT_FROM = 10;
/**
 * 15e (z15d-s4, 180.1 min: "broke the boat ... left the boat's drop (its drop not reached)", never fetched): the boat back
 * after a landing. `bankWalk`: the take-back's walk along the bank to the drop builds its goal from the pathfinder's goals
 * as every module imports them; the line's `await import("mineflayer-pathfinder")` has no named `goals` under tsx, so
 * `new goals.GoalBlock` threw a TypeError that the take-back's catch read as "its drop not reached", whenever the drop was
 * not taken in the first 1.5 s (z15d-s4's drop drifted 1.4 off the bank in 1-deep water; the drill on the run's place: 2.6
 * off, bobbing there for good). Off: the line's import. `fetchAtOnce`: what the take-back still left (the drop, the boat)
 * fetched at once when it is safe (boatBack.ts boatFetchHeld, fetchBoatBack), before the walk goes on: the fetch between
 * programs came 9.7 min later, 844 blocks off, and gave it up (findStronghold walked on).
 */
export const boatBackKnobs = { bankWalk: true, fetchAtOnce: true };
/**
 * 15e: `toTheEdge`: with no point in reach to set the boat at from where the bot stands on the bank (2.5 or more off the
 * water: the drills' bot 3 off it, and where the craft's table was set down), a step to the water's edge first (edgeStand);
 * off: the line ("no open water to set the boat on within reach", the crossing swum). `afloat`: from deep water the jump
 * key held while the boat is set, as a player holds it to stay at the top (on z15d-s4's own sea the bot sank between the
 * uses, its eyes at 62.3, 61.4, 60.5 under the water's top at 62.9, the server's ray met the water at the eyes: no boat in
 * 3 uses, the leg of 160 swum), and a boat that came down out of the hand's reach swum to before the click to get in (the same
 * sea: "set oak_boat on the water", the mount refused, the boat left there and the next two legs swum), and no point found
 * from eyes bobbing under the water's top looked for again with the jump held; off: the line.
 */
export const rowKnobs = { toTheEdge: true, afloat: true };
/** A way on the water is planned this far at most (the loaded world round the bot is some 160); a longer crossing goes in legs. */
const ROUTE_RADIUS = 72;
const ROUTE_NODES = 30000;
const TICK_MS = 50;
const CATCH_UP = 2;
/** A leg with no 1.5 of progress for this many ticks is blocked. */
const BLOCKED_TICKS = 60;
/** The rotation a turn still coasts when let go on the water: 0.9 kept a tick, 0.9 / 0.1. */
const TURN_COAST = 9;

const FRICTION: Record<string, number> = { ice: 0.98, packed_ice: 0.98, frosted_ice: 0.98, blue_ice: 0.989, slime_block: 0.8 };
const SPEED_FACTOR: Record<string, number> = { soul_sand: 0.4, honey_block: 0.4 };

const toNotchianYaw = (yaw: number): number => ((Math.PI - yaw) * 180) / Math.PI;
const fromNotchianYaw = (deg: number): number => Math.PI - (deg * Math.PI) / 180;
const fmt = (p: Vec3Like): string => `(${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10})`;

/** What the boat on the water did, for the tests and the record (also said as the bot's "boat_water" event). */
const events = new WeakMap<Bot, string[]>();
function note(bot: Bot, what: string): void {
  const list = events.get(bot) ?? [];
  list.push(`${new Date().toISOString().slice(11, 19)} ${what}`);
  if (list.length > 60) list.splice(0, list.length - 60);
  events.set(bot, list);
  (bot as unknown as { emit(event: string, what: string): void }).emit("boat_water", what);
}
/** 15e: a line of the boat's for the trace (boatCraft.ts: the boat crafted before a long stretch). */
export function noteBoatWater(bot: Bot, what: string): void {
  note(bot, what);
}
export function boatWaterEvents(bot: Bot): string[] {
  return [...(events.get(bot) ?? [])];
}

/** The world as the boat's physics reads it, with the water's surface in each cell (breathing.ts waterTop). */
export function waterBoatWorld(bot: Bot): BoatWorld {
  const at: BlockAt = (p) => bot.blockAt(p, false);
  return (x, y, z) => {
    const b = at(new Vec3(x, y, z));
    if (!b) return null;
    const shapes = (b as unknown as { shapes?: number[][] }).shapes ?? [];
    const top = waterTop(at, new Vec3(x, y, z));
    const level = b.name === "water" ? Number((b.getProperties() as { level?: number | string }).level ?? 0) : 0;
    return { name: b.name, shapes, friction: FRICTION[b.name] ?? 0.6, speedScale: SPEED_FACTOR[b.name] ?? 1, ...(top !== null ? { water: top - y, source: b.name !== "water" || level === 0 } : {}) };
  };
}

// ---- The way over the water's surface ---------------------------------------------------------------

const blocksBoat = (b: Block | null): boolean => !b || (b.boundingBox !== "empty" && !holdsWater(b)) || ((b as unknown as { shapes?: number[][] }).shapes?.length ?? 0) > 0 || b.name === "bubble_column";

/** A column the boat floats in at the water's top cell `top`: water there (no bubble column), the cell over it open and dry. */
export function floatsAt(at: BlockAt, x: number, z: number, top: number): boolean {
  const w = at(new Vec3(x, top, z));
  const over = at(new Vec3(x, top + 1, z));
  return !!w && holdsWater(w) && w.name !== "bubble_column" && !holdsWater(at(new Vec3(x, top + 1, z))) && !!over && !blocksBoat(over);
}

/** No block in the box's cells at a point (the boat's 1.375 square at the water's top and one over it), no bubble column. */
export function boxFreeAt(at: BlockAt, px: number, pz: number, top: number): boolean {
  const h = BOAT_WIDTH / 2;
  for (let x = Math.floor(px - h); x <= Math.floor(px + h - 1e-7); x++) {
    for (let z = Math.floor(pz - h); z <= Math.floor(pz + h - 1e-7); z++) {
      const w = at(new Vec3(x, top, z));
      if (!w || (!holdsWater(w) && blocksBoat(w)) || w.name === "bubble_column") return false;
      if (blocksBoat(at(new Vec3(x, top + 1, z)))) return false;
    }
  }
  return true;
}

/** The boat's middle may be at the column's middle: it floats there and its box is clear. */
export function boatFits(at: BlockAt, x: number, z: number, top: number): boolean {
  return floatsAt(at, x, z, top) && boxFreeAt(at, x + 0.5, z + 0.5, top);
}

/** The straight line between two points clear for the boat's box (sampled every 0.4). */
export function boatLineClear(at: BlockAt, a: { x: number; z: number }, b: { x: number; z: number }, top: number): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(d / 0.4));
  for (let k = 1; k <= n; k++) {
    const x = a.x + ((b.x - a.x) * k) / n;
    const z = a.z + ((b.z - a.z) * k) / n;
    if (!floatsAt(at, Math.floor(x), Math.floor(z), top) || !boxFreeAt(at, x, z, top)) return false;
  }
  return true;
}

export interface BoatRoute {
  /** The columns' middles from the start to the end. */
  cells: Array<{ x: number; z: number }>;
  /** Whether the end is the goal (else the column nearest the target the water allows). */
  reached: boolean;
  /** From the end to the target. */
  left: number;
}

/**
 * A way for the boat over the water's surface at `top` from the column `from` (A*, the 8 directions, a
 * diagonal only between two columns the boat fits): to a column within `range` of the target (horizontal),
 * else to the one nearest it among those within ROUTE_RADIUS of the start. Null when the start does not
 * fit the boat. Pure: the world comes in as a lookup. mon1: no column in `avoid` (an ocean monument's zone).
 */
export function boatRoute(at: BlockAt, from: { x: number; z: number }, target: { x: number; z: number }, top: number, range = 1.5, radius = ROUTE_RADIUS, maxNodes = ROUTE_NODES, avoid: Box | null = null): BoatRoute | null {
  const sx = Math.floor(from.x);
  const sz = Math.floor(from.z);
  const fitCache = new Map<number, boolean>();
  const key = (x: number, z: number): number => (x - sx + 4096) * 8192 + (z - sz + 4096);
  const fits = (x: number, z: number): boolean => {
    if (Math.abs(x - sx) > radius || Math.abs(z - sz) > radius) return false;
    // mon1: not through an ocean monument's zone (the caller's, the start outside it).
    if (avoid && inside(avoid, x + 0.5, z + 0.5)) return false;
    const k = key(x, z);
    let f = fitCache.get(k);
    if (f === undefined) {
      f = boatFits(at, x, z, top);
      fitCache.set(k, f);
    }
    return f;
  };
  if (!fits(sx, sz)) return null;
  const h = (x: number, z: number): number => Math.hypot(x + 0.5 - target.x, z + 0.5 - target.z);
  const g = new Map<number, number>();
  const parent = new Map<number, number>();
  const open: Array<{ k: number; x: number; z: number; f: number }> = [];
  const push = (n: { k: number; x: number; z: number; f: number }): void => {
    open.push(n);
    let i = open.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p].f <= open[i].f) break;
      [open[p], open[i]] = [open[i], open[p]];
      i = p;
    }
  };
  const pop = (): { k: number; x: number; z: number; f: number } => {
    const top0 = open[0];
    const last = open.pop()!;
    if (open.length > 0) {
      open[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < open.length && open[l].f < open[m].f) m = l;
        if (r < open.length && open[r].f < open[m].f) m = r;
        if (m === i) break;
        [open[m], open[i]] = [open[i], open[m]];
        i = m;
      }
    }
    return top0;
  };
  const startK = key(sx, sz);
  g.set(startK, 0);
  push({ k: startK, x: sx, z: sz, f: h(sx, sz) });
  let best = { k: startK, x: sx, z: sz, d: h(sx, sz) };
  let reached: { k: number; x: number; z: number } | null = null;
  const closed = new Set<number>();
  let nodes = 0;
  while (open.length > 0 && nodes < maxNodes) {
    const n = pop();
    if (closed.has(n.k)) continue;
    closed.add(n.k);
    nodes++;
    const d = h(n.x, n.z);
    if (d < best.d) best = { k: n.k, x: n.x, z: n.z, d };
    if (d <= range) {
      reached = n;
      break;
    }
    const gn = g.get(n.k)!;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const x = n.x + dx;
        const z = n.z + dz;
        if (!fits(x, z)) continue;
        if (dx !== 0 && dz !== 0 && (!fits(n.x + dx, n.z) || !fits(n.x, n.z + dz))) continue;
        const k = key(x, z);
        const cost = gn + (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1);
        if (cost >= (g.get(k) ?? Infinity)) continue;
        g.set(k, cost);
        parent.set(k, n.k);
        push({ k, x, z, f: cost + h(x, z) });
      }
    }
  }
  const end = reached ?? best;
  const cells: Array<{ x: number; z: number }> = [];
  for (let k: number | undefined = end.k; k !== undefined; k = parent.get(k)) {
    const x = Math.floor(k / 8192) - 4096 + sx;
    const z = (k % 8192) - 4096 + sz;
    cells.push({ x: x + 0.5, z: z + 0.5 });
  }
  cells.reverse();
  return { cells, reached: reached !== null, left: Math.round(h(end.x, end.z) * 10) / 10 };
}

/** The water's top cell where the bot is: its own column when in water, else the nearest water within 4 a little under its feet. */
export function waterTopNear(at: BlockAt, p: Vec3Like): number | null {
  const feet = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  for (const dy of [0, 1, -1]) {
    if (holdsWater(at(feet.offset(0, dy, 0))) && !holdsWater(at(feet.offset(0, dy + 1, 0)))) return feet.y + dy;
  }
  if (holdsWater(at(feet))) {
    let y = feet.y;
    for (let k = 0; k < 40 && holdsWater(at(new Vec3(feet.x, y + 1, feet.z))); k++) y++;
    return y;
  }
  for (let r = 1; r <= 4; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        for (const dy of [-1, -2, 0, -3]) {
          const c = feet.offset(dx, dy, dz);
          if (holdsWater(at(c)) && !holdsWater(at(c.offset(0, 1, 0))) && !blocksBoat(at(c.offset(0, 1, 0)))) return c.y;
        }
      }
    }
  }
  return null;
}

/**
 * Where the bot gets out at the end of a way on the water: a cell on land beside the water within 2.6 of
 * `near` (the boat's end), its floor level with the water's top cell (the rider set on it by the
 * dismount) or one or two over it (the boat's top, then out of the water from beside the bank), the
 * lowest first, then the nearest to `toward`. Its feet's cell, or null.
 */
export function landingBeside(at: BlockAt, near: { x: number; z: number }, top: number, toward: { x: number; z: number }): Vec3 | null {
  const stand = (c: Vec3): boolean => {
    const floor = at(c.offset(0, -1, 0));
    const feet = at(c);
    const head = at(c.offset(0, 1, 0));
    return !!floor && floor.boundingBox === "block" && !holdsWater(floor) && !/magma|campfire/.test(floor.name) && !!feet && feet.boundingBox === "empty" && !holdsWater(feet) && !!head && head.boundingBox === "empty" && !holdsWater(head);
  };
  let best: { c: Vec3; score: number } | null = null;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const x = Math.floor(near.x) + dx;
      const z = Math.floor(near.z) + dz;
      const d = Math.hypot(x + 0.5 - near.x, z + 0.5 - near.z);
      if (d > 2.6) continue;
      for (const up of [1, 2, 3]) {
        const c = new Vec3(x, top + up, z);
        if (!stand(c)) continue;
        // Beside the water: a side of its column at the water's top is water the boat floats in.
        if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([sx, sz]) => floatsAt(at, x + sx, z + sz, top))) continue;
        const score = (up - 1) * 3 + d + 0.2 * Math.hypot(x + 0.5 - toward.x, z + 0.5 - toward.z);
        if (!best || score < best.score) best = { c, score };
        break;
      }
    }
  }
  return best?.c ?? null;
}

// ---- Setting the boat on the water, the ride, getting out ------------------------------------------

function send(bot: Bot, name: string, params: Record<string, unknown>): void {
  (bot._client as unknown as { write(name: string, params: unknown): void }).write(name, params);
}

/**
 * The point on the water's surface to set the boat at: a column 1.3 to 4 off where the boat fits, its
 * surface within reach of the eyes and in sight (no block on the ray), the eyes over the surface; the one
 * most toward `toward` at about 2 off. Null when none.
 */
export function boatSpot(at: BlockAt, eye: Vec3, feet: Vec3Like, top: number, toward: { x: number; z: number }, clearRay: (from: Vec3, to: Vec3) => boolean): Vec3 | null {
  let best: { p: Vec3; score: number } | null = null;
  const dir = { x: toward.x - feet.x, z: toward.z - feet.z };
  const dn = Math.hypot(dir.x, dir.z) || 1;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      const x = Math.floor(feet.x) + dx;
      const z = Math.floor(feet.z) + dz;
      const off = Math.hypot(x + 0.5 - feet.x, z + 0.5 - feet.z);
      if (off < 1.3 || off > 4) continue;
      if (!boatFits(at, x, z, top)) continue;
      const surface = waterTop(at, new Vec3(x, top, z));
      if (surface === null) continue;
      const p = new Vec3(x + 0.5, surface, z + 0.5);
      if (eye.y < p.y + 0.3 || eye.distanceTo(p) > BLOCK_INTERACTION_RANGE - 0.2) continue;
      if (!clearRay(eye, p)) continue;
      const along = ((x + 0.5 - feet.x) * dir.x + (z + 0.5 - feet.z) * dir.z) / (dn * off);
      const score = -along * 2 + Math.abs(off - 2);
      if (!best || score < best.score) best = { p, score };
    }
  }
  return best?.p ?? null;
}

/** 15e: in deep water: water in the feet's cell and the one under them. */
function deepAt(bot: Bot): boolean {
  return holdsWater(bot.blockAt(bot.entity.position.floored())) && holdsWater(bot.blockAt(bot.entity.position.offset(0, -1, 0).floored()));
}

/** 15e: in the water, forward toward the boat (the jump held) until it is in the hand's reach, at most 3 s. Whether it is. */
async function swimToBoat(ctx: ActionContext, boat: Entity): Promise<boolean> {
  const { bot } = ctx;
  const inReach = (): boolean => !bot.entities[boat.id] || entityInReach(bot, boat).ok;
  if (inReach()) return true;
  try {
    bot.setControlState("jump", true);
    bot.setControlState("forward", true);
    const deadline = Date.now() + 3000;
    while (!inReach() && Date.now() < deadline) {
      throwIfAborted(ctx);
      const p = bot.entity.position;
      await bot.look(Math.atan2(-(boat.position.x - p.x), -(boat.position.z - p.z)), 0, true);
      await sleep(ctx, 100);
    }
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("jump", false);
  }
  return inReach();
}

/**
 * 15e: a dry stand within 4 of the feet (their level, one up or down) from whose eyes `boatSpot` finds a point to set the
 * boat at: the nearest the feet first, then the nearest the target. Its feet's cell, or null. Pure: the world comes in as
 * a lookup.
 */
export function edgeStand(at: BlockAt, feet: Vec3Like, top: number, toward: { x: number; z: number }, clearRay: (from: Vec3, to: Vec3) => boolean): Vec3 | null {
  const open = (b: Block | null): boolean => !!b && b.boundingBox === "empty" && !holdsWater(b);
  const f = new Vec3(Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z));
  let best: { c: Vec3; score: number } | null = null;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      for (const dy of [0, -1, 1]) {
        const c = f.offset(dx, dy, dz);
        const d = Math.hypot(c.x + 0.5 - feet.x, c.z + 0.5 - feet.z);
        if (d > 4) continue;
        const floor = at(c.offset(0, -1, 0));
        if (!floor || floor.boundingBox !== "block" || holdsWater(floor) || !open(at(c)) || !open(at(c.offset(0, 1, 0)))) continue;
        const middle = new Vec3(c.x + 0.5, c.y, c.z + 0.5);
        if (!boatSpot(at, middle.offset(0, 1.62, 0), middle, top, toward, clearRay)) continue;
        const score = d + 0.05 * Math.hypot(c.x + 0.5 - toward.x, c.z + 0.5 - toward.z);
        if (!best || score < best.score) best = { c, score };
      }
    }
  }
  return best?.c ?? null;
}

/** As a player sets a boat on the water: the boat in hand, the look at the surface point, the item used (the server's ray meets the water there). */
async function placeOnWater(ctx: ActionContext, boatName: string, aim: Vec3): Promise<Entity> {
  const { bot } = ctx;
  // 15e (rowKnobs.afloat): in deep water (no floor under the feet's cell) the jump key held while the boat is set.
  const afloat = rowKnobs.afloat && deepAt(bot);
  if (afloat) bot.setControlState("jump", true);
  try {
    return await placeOnWaterHeld(ctx, boatName, aim);
  } finally {
    if (afloat) bot.setControlState("jump", false);
  }
}

async function placeOnWaterHeld(ctx: ActionContext, boatName: string, aim: Vec3): Promise<Entity> {
  const { bot } = ctx;
  return ctx.hand.run(async () => {
    await equipUnlocked(ctx, boatName);
    const known = new Set(Object.values(bot.entities).filter((e) => isBoatEntity(e)).map((e) => e.id));
    const before = boatCount(bot);
    for (let attempt = 1; attempt <= 3; attempt++) {
      throwIfAborted(ctx);
      await bot.lookAt(aim, true);
      await sleep(ctx, attempt === 1 ? 60 : 250);
      const spawned = new Promise<Entity | null>((resolve) => {
        const timer = setTimeout(() => {
          bot.removeListener("entitySpawn", onSpawn);
          resolve(null);
        }, 1500);
        const onSpawn = (e: Entity): void => {
          if (!isBoatEntity(e) || e.position.distanceTo(aim) > 2) return;
          clearTimeout(timer);
          bot.removeListener("entitySpawn", onSpawn);
          resolve(e);
        };
        bot.on("entitySpawn", onSpawn);
      });
      bot.swingArm("right");
      bot.activateItem();
      bot.usingHeldItem = false;
      let boat = await spawned;
      if (!boat && boatCount(bot) < before) boat = Object.values(bot.entities).find((e) => isBoatEntity(e) && !known.has(e.id) && e.position.distanceTo(aim) < 6) ?? null;
      if (boat) {
        note(bot, `set ${boatName} on the water at ${fmt(boat.position)}${attempt > 1 ? ` (use ${attempt})` : ""}`);
        return boat;
      }
      note(bot, `use ${attempt} at ${fmt(aim)} set no boat (eyes ${fmt(eyePosition(bot))})`);
    }
    throw new ActionError("failed", `the server set no boat on the water at ${fmt(aim)} in 3 uses`);
  });
}

export interface RideEnd {
  outcome: "arrived" | "landed" | "blocked" | "out" | "stopped" | "time" | "sinking";
  state: BoatState;
  ticks: number;
  corrections: number;
  /** Blocks along the way (the boat's path). */
  rode: number;
}

/** The point to steer at: the furthest of the next 10 points of the way the boat's box has a clear line to, else the next. */
function aimAlong(at: BlockAt, s: BoatState, cells: Array<{ x: number; z: number }>, from: number, top: number): number {
  let j = from;
  for (let k = Math.min(cells.length - 1, from + 10); k > from; k--) {
    if (boatLineClear(at, { x: s.x, z: s.z }, cells[k], top)) {
      j = k;
      break;
    }
  }
  return j;
}

/**
 * The ride along `cells` (the client's part, as boatDrop's rideOff): each tick the boat's physics on the
 * water and what a vanilla client sends; turned with A or D toward the point steered at (the turn's coast
 * counted), forward while the heading is within 50 of it. At the end: with `land`, driven against it until
 * the bank stops the boat; else let coast to a stop within `range` of the last point.
 */
async function ride(ctx: ActionContext, boat: Entity, cells: Array<{ x: number; z: number }>, end: { land: Vec3 | null; range: number }, top: number, timeoutMs: number): Promise<RideEnd> {
  const { bot } = ctx;
  const st = stateOf(bot);
  const world = waterBoatWorld(bot);
  const at: BlockAt = (p) => bot.blockAt(p, false);
  const start = boatMedium(world, boat.position.x, boat.position.y, boat.position.z);
  let s: BoatState = { x: boat.position.x, y: boat.position.y, z: boat.position.z, vx: 0, vy: 0, vz: 0, yaw: toNotchianYaw(boat.yaw), turnRate: 0, onGround: false, status: start?.status ?? "in_water", ...(start?.waterLine !== undefined ? { waterLine: start.waterLine } : {}) };
  let corrections = 0;
  const onCorrection = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    s = { ...s, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0 };
  };
  let thrownOut = false;
  const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
    if (packet.entityId === boat.id && !packet.passengers.includes(bot.entity.id)) thrownOut = true;
  };
  const onForced = (): void => {
    thrownOut = true;
  };
  bot._client.on("vehicle_move", onCorrection);
  bot._client.on("set_passengers", onPassengers);
  bot.on("forcedMove", onForced);
  st.riding = true;
  stopNavigation(bot);
  let lastKeys = "";
  const keys = (input: BoatInput): void => {
    const k = `${input.forward ? "f" : ""}${input.back ? "b" : ""}${input.left ? "l" : ""}${input.right ? "r" : ""}`;
    if (k === lastKeys) return;
    lastKeys = k;
    send(bot, "player_input", { inputs: { forward: input.forward, backward: input.back, left: input.left, right: input.right, jump: false, shift: false, sprint: false } });
  };
  let i = 0;
  let tick = 0;
  let rode = 0;
  let approach = false;
  let pressed = 0;
  let progress = { at: 0, x: s.x, z: s.z };
  let outcome: RideEnd["outcome"] = "stopped";
  const deadline = Date.now() + timeoutMs;
  const t0 = performance.now();
  try {
    for (;;) {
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
      if (ctx.signal.aborted) break;
      if (Date.now() > deadline) {
        outcome = "time";
        break;
      }
      // The point steered at.
      const last = cells[cells.length - 1];
      while (i < cells.length - 1 && Math.hypot(cells[i].x - s.x, cells[i].z - s.z) < 1.2) i++;
      i = aimAlong(at, s, cells, i, top);
      const atEnd = i >= cells.length - 1 && Math.hypot(last.x - s.x, last.z - s.z) < 1.5;
      if (atEnd && end.land) approach = true;
      const aim = approach && end.land ? { x: end.land.x + 0.5, z: end.land.z + 0.5 } : cells[i];
      const want = yawToward(aim.x - s.x, aim.z - s.z);
      const diff = yawDiff(s.yaw, want);
      const turn = diff - s.turnRate * TURN_COAST;
      const speed = Math.hypot(s.vx, s.vz);
      const toEnd = Math.hypot(last.x - s.x, last.z - s.z);
      // Let coast to the last point (it keeps 0.9 a tick: 9 times the speed still to go).
      const coasting = !end.land && i >= cells.length - 1 && toEnd <= Math.max(end.range, speed * 9 + 0.3);
      const input: BoatInput = { ...NO_INPUT, right: turn > 2, left: turn < -2, forward: !coasting && Math.abs(diff) < 50 };
      if (approach) {
        input.forward = Math.abs(diff) < 50;
        if (input.forward) pressed++;
      }
      const next = boatTick(s, input, world);
      if (next.unknown) continue;
      if (next.status === "under_water" || next.status === "under_flowing_water") {
        s = next;
        outcome = "sinking";
        break;
      }
      keys(input);
      rode += Math.hypot(next.x - s.x, next.z - s.z);
      s = next;
      send(bot, "steer_boat", { leftPaddle: (input.right && !input.left) || input.forward, rightPaddle: (input.left && !input.right) || input.forward });
      send(bot, "look", { yaw: s.yaw, pitch: 10, flags: { onGround: false, hasHorizontalCollision: false } });
      send(bot, "vehicle_move", { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, onGround: s.onGround });
      bot.entity.position.set(s.x, s.y + RIDER_DY, s.z);
      bot.entity.velocity.set(s.vx, s.vy, s.vz);
      bot.entity.yaw = fromNotchianYaw(s.yaw);
      bot.entity.onGround = false;
      boat.position.set(s.x, s.y, s.z);
      if (Math.hypot(s.x - progress.x, s.z - progress.z) >= 1.5) progress = { at: tick, x: s.x, z: s.z };
      if (approach) {
        // Against the bank: stopped by it with forward held, or the box at the land's column.
        const h = BOAT_WIDTH / 2;
        const touching = end.land && s.x + h > end.land.x - 0.05 && s.x - h < end.land.x + 1.05 && s.z + h > end.land.z - 0.05 && s.z - h < end.land.z + 1.05;
        if ((touching && speed < 0.05) || (pressed > 10 && speed < 0.01) || tick - progress.at > 40) {
          outcome = "landed";
          break;
        }
        continue;
      }
      if (!end.land && i >= cells.length - 1 && toEnd <= end.range + 0.5 && speed < 0.03) {
        outcome = "arrived";
        break;
      }
      if (tick - progress.at > BLOCKED_TICKS) {
        outcome = "blocked";
        break;
      }
    }
  } finally {
    keys(NO_INPUT);
    send(bot, "steer_boat", { leftPaddle: false, rightPaddle: false });
    bot._client.removeListener("vehicle_move", onCorrection);
    bot._client.removeListener("set_passengers", onPassengers);
    bot.removeListener("forcedMove", onForced);
    if (outcome === "out") {
      st.riding = false;
      (bot as unknown as { vehicle: Entity | null }).vehicle = null;
    }
  }
  return { outcome, state: s, ticks: tick, corrections, rode: Math.round(rode * 10) / 10 };
}

/**
 * Out of the boat: the look turned to `face` (the server sets the rider at the side it looks to), the sneak
 * key. Where the server set the bot: on land beside the boat, or on the boat's top (held there, physics
 * off, until the boat is broken: mineflayer knows no entity to stand on), or in the water.
 */
async function getOutOnWater(ctx: ActionContext, boat: Entity, face: Vec3Like | null): Promise<"land" | "boat_top" | "water"> {
  const { bot } = ctx;
  const st = stateOf(bot);
  if (face) {
    const yaw = yawToward(face.x - boat.position.x, face.z - boat.position.z);
    send(bot, "look", { yaw, pitch: 20, flags: { onGround: false, hasHorizontalCollision: false } });
    bot.entity.yaw = fromNotchianYaw(yaw);
    await new Promise((r) => setTimeout(r, 60));
  }
  let where = null as "land" | "boat_top" | "water" | null;
  const out = new Promise<boolean>((resolve) => {
    const finish = (ok: boolean): void => {
      clearTimeout(timer);
      bot._client.removeListener("set_passengers", onPassengers);
      bot.removeListener("forcedMove", onForced);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 2500);
    const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
      if (packet.entityId === boat.id && !packet.passengers.includes(bot.entity.id) && where === null) {
        // The passengers before the teleport: wait for it a moment (finish on the teleport).
        setTimeout(() => finish(true), 400);
      }
    };
    const onForced = (): void => {
      // Where the server set the bot, read before any physics tick moves it.
      const p = bot.entity.position;
      const h = BOAT_WIDTH / 2 + 0.3;
      if (bot.entities[boat.id] && Math.abs(p.x - boat.position.x) < h && Math.abs(p.z - boat.position.z) < h && p.y >= boat.position.y + BOAT_HEIGHT - 0.2) {
        bot.physicsEnabled = false;
        st.onBoat = true;
        st.boatId = boat.id;
        where = "boat_top";
      } else where = holdsWater(bot.blockAt(p.floored())) ? "water" : "land";
      finish(true);
    };
    bot._client.on("set_passengers", onPassengers);
    bot.on("forcedMove", onForced);
  });
  st.dismounting = true;
  try {
    send(bot, "player_input", { inputs: { forward: false, backward: false, left: false, right: false, jump: false, shift: true, sprint: false } });
    const ok = await out;
    send(bot, "player_input", { inputs: { forward: false, backward: false, left: false, right: false, jump: false, shift: false, sprint: false } });
    st.riding = false;
    (bot as unknown as { vehicle: Entity | null }).vehicle = null;
    if (!ok) throw new ActionError("failed", "the server did not let the bot out of the boat");
  } finally {
    st.dismounting = false;
    st.riding = false;
  }
  const result = where ?? (holdsWater(bot.blockAt(bot.entity.position.floored())) ? "water" : "land");
  note(bot, `out of the boat ${result === "boat_top" ? "onto its top" : result === "land" ? "onto the land" : "into the water"} at ${fmt(bot.entity.position)}`);
  return result;
}

/**
 * The boat back into the inventory after a ride: broken (boatDrop's breakBoat: from its top under the
 * feet, or from the land beside it) and its drop taken: where it floats beside the land it is taken up
 * at the edge (the game takes an item within a block of the box); from the boat's top the bot is in the
 * water with it. `swimFor`: may it swim for a drop that drifted off (asked when it comes to that: not with drowned at hand).
 */
async function takeBack(ctx: ActionContext, boat: Entity, before: number, swimFor: () => boolean): Promise<boolean> {
  const { bot } = ctx;
  const reach = entityInReach(bot, boat);
  const broken = await breakBoat(ctx, boat);
  if (!broken) {
    note(bot, `could not break the boat at ${fmt(boat.position)} (from ${fmt(bot.entity.position)}, ${reach.ok ? "in reach" : `not in reach: ${reach.why}`}, holding ${bot.heldItem?.name ?? "nothing"})`);
    return false;
  }
  note(bot, `broke the boat at ${fmt(broken.where)}`);
  if (await waitFor(ctx, () => boatCount(bot) >= before, 1500, 50)) return true;
  // From the land: along the bank to the dry cell nearest where the drop floats, sneaking to its edge (the game
  // takes an item within a block of the box), not into the water.
  if (!holdsWater(bot.blockAt(bot.entity.position.floored())) && (await dropFromTheBank(ctx, broken.where, broken.known))) {
    if (await waitFor(ctx, () => boatCount(bot) >= before, 1500, 50)) return true;
  }
  if (!swimFor()) return boatCount(bot) >= before;
  await pickUpNewDrops(ctx, broken.where, broken.known).catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  return boatCount(bot) >= before;
}

/** 7m: the dry stand nearest a drop floating beside the bank (within 3 of the bot), walked to, and the edge toward the drop sneaked to. True when it got there. 15e: exported for the drill. */
export async function dropFromTheBank(ctx: ActionContext, where: Vec3, known: Set<number>): Promise<boolean> {
  const { bot } = ctx;
  let drop = Object.values(bot.entities).filter((e) => e.name === "item" && !known.has(e.id) && e.position.distanceTo(where) <= 4)[0];
  // A boat's drop goes under first and comes up drifting (measured: 3 under and 1.5 off a second and a half
  // after the break): waited for at the surface, up to 3 s.
  if (drop) {
    const id = drop.id;
    await waitFor(ctx, () => !bot.entities[id] || holdsWater(bot.blockAt(bot.entities[id].position.offset(0, 0.5, 0).floored())) === false || waterTop((p) => bot.blockAt(p), bot.entities[id].position.floored()) === null, 3000, 100);
    drop = bot.entities[id] ?? drop;
    if (!bot.entities[id]) return true;
  }
  if (!drop) {
    note(bot, `no drop seen within 4 of ${fmt(where)} (items near: ${Object.values(bot.entities).filter((e) => e.name === "item" && e.position.distanceTo(where) <= 8).map((e) => fmt(e.position)).join(", ") || "none"})`);
    return false;
  }
  const { dryStand } = await import("./swim");
  const at: BlockAt = (p) => bot.blockAt(p);
  const feet = bot.entity.position.floored();
  let best: { c: Vec3; d: number } | null = null;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (const dy of [0, 1, -1]) {
        const c = feet.offset(dx, dy, dz);
        if (!dryStand(at, c)) continue;
        const d = Math.hypot(c.x + 0.5 - drop.position.x, c.z + 0.5 - drop.position.z);
        if (!best || d < best.d) best = { c, d };
      }
    }
  }
  if (!best || best.d > 2.2) {
    note(bot, `the drop at ${fmt(drop.position)}: no dry cell within 2.2 of it to take it from`);
    return false;
  }
  // 15e (boatBackKnobs.bankWalk): the goals as every module imports them; off, the line's dynamic import, whose `goals` is
  // undefined under tsx (the TypeError below, before the walk, read by the take-back's catch as "its drop not reached").
  const goalsNow = boatBackKnobs.bankWalk ? goals : ((await import("mineflayer-pathfinder")) as unknown as { goals: typeof goals }).goals;
  await runGoal(ctx, new goalsNow.GoalBlock(best.c.x, best.c.y, best.c.z), 4000, "to the bank by the boat's drop").catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  const target = bot.entities[drop.id]?.position ?? drop.position;
  const p = bot.entity.position;
  await bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, () => !bot.entities[drop.id], 1200, 50);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  note(bot, `the drop at ${fmt(bot.entities[drop.id]?.position ?? drop.position)} ${bot.entities[drop.id] ? "still there" : "taken"} from the bank at ${fmt(bot.entity.position)}`);
  return true;
}

/**
 * 15e: the boat or its drop this ride just left (boatDrop.ts leftBoats), fetched now when it is safe (boatBack.ts
 * boatFetchHeld: the bot's own safety, no drowned within 24 of it, no lava by it) by the fetch between programs' own way
 * (fetchBoatBack: to it, the boat broken or the drop taken, out of the water). Held: left to the fetch between programs.
 * Whether a boat is carried as before the ride.
 */
async function fetchLeftAtOnce(ctx: ActionContext, boat: Entity, before: number): Promise<boolean> {
  const { bot } = ctx;
  const left = boatsLeftBehind(bot).find((l) => (l.kind === "boat" && l.id === boat.id) || (l.kind === "drop" && l.at.distanceTo(boat.position) < 2));
  if (!left) return boatCount(bot) >= before;
  const { boatFetchHeld, fetchBoatBack } = await import("./boatBack");
  const held = boatFetchHeld(bot, left.at);
  if (held) {
    note(bot, `the boat left at ${fmt(left.at)} not fetched at once: ${held}`);
    return false;
  }
  const words = await fetchBoatBack(ctx, left).catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return `the fetch failed: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`;
  });
  note(bot, `at once: ${words}`);
  return boatCount(bot) >= before;
}

export interface RowResult {
  /** Blocks rowed, and how long the whole took (setting the boat to having it back). */
  rode: number;
  seconds: number;
  /** Seconds in the boat. */
  rideSeconds: number;
  from: Vec3Like;
  to: Vec3Like;
  /** How the last leg ended. */
  outcome: RideEnd["outcome"];
  legs: number;
  /** Where the bot got out: onto the land, onto the boat's top (then into the water), or into the water. */
  out: "land" | "boat_top" | "water";
  /** The land it got out at, when any. */
  landing: Vec3Like | null;
  boatBack: boolean;
  /** Hits taken in the boat. */
  hits: number;
  corrections: number;
}

export interface RowOptions {
  /** Within this of the target is there (horizontal; default 1.5). */
  range?: number;
  timeoutMs?: number;
  /** The land to get out onto at the end (its feet's cell); else the landing beside the way's end nearest the target. */
  land?: Vec3Like | null;
  /** May the boat's drop be swum for after (default true; the flight from drowned: only with none within 12, asked then). */
  swimForDrop?: boolean | (() => boolean);
}

/** mon1: two boxes on the map share a cell. */
const overlap = (a: Box, b: Box): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;

/**
 * mon1: the zone's band at its edge (inside its margin over the elders' 50 for their wander, monument.ts ELDER_WANDER) in which a
 * boat counts as at the edge, not in the zone: a ride stops up to two blocks off where it was sent (drill 2: a boat 0.3 inside a zone grown by a block
 * since the look before was sent "out to its edge" 0.8 off, arrived after 0 blocks, and again, leg after leg).
 */
const EDGE_BAND = 2;
/** mon1: a corner this near the boat is the one it is at (the ride stops up to 2.5 off it): the next one is looked for. */
const AT_CORNER = 4;

type XZ = { x: number; z: number };

/**
 * mon1 (monumentKnobs.boatRound): a leg's way by an ocean monument's zone. From deep in it (more than EDGE_BAND in), straight out
 * to its nearest edge (`exit`); the way's end in it moved out to its edge on the boat's side (with endOut on; off, no way round
 * to an end in it); else by a corner of it (4o2's wayRound, the swim's way round) with no column of it in the route (`avoid`).
 * A boat in the edge band goes round the zone less the band, which it is out of. Pure.
 */
export function legByZone(zone: Box | null, here: XZ, goal: XZ, endOut: boolean): { aim: XZ; goal: XZ; avoid: Box | null; exit: boolean; corner: XZ | null } {
  const none = { aim: goal, goal, avoid: null, exit: false, corner: null };
  if (!zone) return none;
  const deep: Box = { ...zone, minX: zone.minX + EDGE_BAND, maxX: zone.maxX - EDGE_BAND, minZ: zone.minZ + EDGE_BAND, maxZ: zone.maxZ - EDGE_BAND };
  if (inside(deep, here.x, here.z)) {
    const out = outToEdge(zone, here, here);
    return { ...none, aim: { x: out.x, z: out.z }, exit: true };
  }
  let end = goal;
  if (endOut && inside(zone, goal.x, goal.z)) {
    const moved = outToEdge(zone, goal, here);
    end = { x: moved.x, z: moved.z };
  }
  const box = inside(zone, here.x, here.z) ? deep : zone;
  if (inside(box, end.x, end.z)) return { ...none, aim: end, goal: end };
  const corner = wayRound(box, { x: here.x, y: 0, z: here.z }, { x: end.x, y: 0, z: end.z }, AT_CORNER);
  return { aim: corner ? { x: corner.x, z: corner.z } : end, goal: end, avoid: box, exit: false, corner: corner ? { x: corner.x, z: corner.z } : null };
}

/** mon1: the most a ride out of a monument's zone takes before the bot gets out where it is. */
const RIDE_OUT_MS = 20_000;

/**
 * mon1 (monumentKnobs.endOut): with the boat in an ocean monument's zone at a ride's end, out to its nearest edge first, so that
 * the bot never gets out in it. The program's cut does not end this ride (it is the way out of the guardians' beams and the
 * elders' reach), its own time does. True when it rode out.
 */
async function rideOutOfZone(ctx: ActionContext, boat: Entity, top: number): Promise<boolean> {
  const { bot } = ctx;
  const here = { x: boat.position.x, z: boat.position.z };
  const zone = zoneNear(bot, { x: here.x, y: top, z: here.z }, 96);
  if (!zone || !inside(zone, here.x, here.z)) return false;
  const out = outToEdge(zone, here, here);
  const at: BlockAt = (p) => bot.blockAt(p, false);
  const route = boatRoute(at, here, out, top, 1.5);
  if (!route || route.cells.length < 1) return false;
  const own = new AbortController();
  const end = await ride({ ...ctx, signal: own.signal }, boat, route.cells, { land: null, range: 1.5 }, top, RIDE_OUT_MS);
  note(bot, `rode out of an ocean monument's reach before getting out: ${end.outcome} after ${end.rode} blocks at ${fmt(end.state)}`);
  return true;
}

/** A ride's way toward a goal on the water, leg by leg: the crossing's (row) and the seat's (mount2: rowSeated). */
interface Way {
  /** mon1: the way's end, moved out of an ocean monument's zone where it lay in one. */
  goal: XZ;
  /** The land the last leg drove against, when any. */
  landing: Vec3 | null;
  lastEnd: RideEnd | null;
  legs: number;
  rode: number;
  corrections: number;
  roundNoted: string;
  /** mon1: the zone of the ride (boatRound): the zones seen from the boat joined while they overlap (one monument's). */
  zone: Box | null;
}
const newWay = (target: XZ): Way => ({ goal: { x: target.x, z: target.z }, landing: null, lastEnd: null, legs: 0, rode: 0, corrections: 0, roundNoted: "", zone: null });

/**
 * mon1 (monumentKnobs.endOut): the way's end out of an ocean monument's zone, at its edge on the side the bot comes from;
 * looked at again each leg, as the zone's chunks and elders come in.
 */
function wayEndOut(bot: Bot, way: Way, top: number, from: XZ): void {
  if (!monumentKnobs.endOut) return;
  const goal = way.goal;
  const moved = outToEdge(zoneNear(bot, { x: goal.x, y: top, z: goal.z }), goal, from);
  if (moved.x === goal.x && moved.z === goal.z) return;
  note(bot, `the way's end ${fmt({ x: goal.x, y: top, z: goal.z })} lies in an ocean monument's reach: it ends at its edge ${fmt({ x: moved.x, y: top, z: moved.z })} instead`);
  way.goal = { x: moved.x, z: moved.z };
}

/**
 * The legs of a ride in `boat` toward the way's goal (in legs of up to 72, the bot in the boat throughout): each leg a way
 * planned over the surface and ridden, until it arrives, lands against the bank, or gets no further. `landWanted`: the land
 * to drive against at the end (the caller's), else the landing beside the way's end where the water ends short of the goal.
 */
async function rideWay(ctx: ActionContext, boat: Entity, way: Way, top: number, range: number, deadline: number, landWanted: Vec3Like | null | undefined): Promise<void> {
  const { bot } = ctx;
  const at: BlockAt = (p) => bot.blockAt(p, false);
  const zoneOfRide = (here: XZ): Box | null => {
    const now = zoneNear(bot, { x: here.x, y: top, z: here.z }, 128);
    if (now) way.zone = way.zone && overlap(way.zone, now) ? { minX: Math.min(way.zone.minX, now.minX), maxX: Math.max(way.zone.maxX, now.maxX), minZ: Math.min(way.zone.minZ, now.minZ), maxZ: Math.max(way.zone.maxZ, now.maxZ) } : now;
    return way.zone;
  };
  for (;;) {
    throwIfAborted(ctx);
    way.legs++;
    const here = { x: boat.position.x, z: boat.position.z };
    wayEndOut(bot, way, top, here);
    // mon1 (monumentKnobs.boatRound): an ocean monument's zone (its elders' Mining Fatigue reaches a rider) gone round
    // (legByZone). The zone is the ride's: the zones seen on it joined (zoneOfRide), so that a corner got out to is not in the
    // zone of the next leg's look (an elder out of the client's tracking widens the zone to the blocks' 50).
    let aim = way.goal;
    let avoid: Box | null = null;
    if (monumentKnobs.boatRound) {
      const goal = way.goal;
      const leg = legByZone(zoneOfRide(here), here, goal, monumentKnobs.endOut);
      if (leg.exit) note(bot, `in an ocean monument's reach at ${fmt({ x: here.x, y: top, z: here.z })}: out to its edge ${fmt({ x: leg.aim.x, y: top, z: leg.aim.z })} first`);
      if (leg.goal !== goal) note(bot, `the way's end ${fmt({ x: goal.x, y: top, z: goal.z })} lies in an ocean monument's reach: it ends at its edge ${fmt({ x: leg.goal.x, y: top, z: leg.goal.z })} instead`);
      if (leg.corner && way.roundNoted !== `${leg.corner.x},${leg.corner.z}`) note(bot, `round an ocean monument's reach by ${fmt({ x: leg.corner.x, y: top, z: leg.corner.z })}`);
      if (leg.corner) way.roundNoted = `${leg.corner.x},${leg.corner.z}`;
      way.goal = leg.goal;
      aim = leg.aim;
      avoid = leg.avoid;
    }
    const goal = way.goal;
    const byCorner = aim !== goal;
    const route = boatRoute(at, here, aim, top, byCorner ? 1.5 : range, ROUTE_RADIUS, ROUTE_NODES, avoid);
    if (!route || route.cells.length < 1) break;
    // The land to get out onto: the caller's when the way ends by it, else the landing beside the end (none at a corner).
    const endCell = route.cells[route.cells.length - 1];
    const flatToTarget = Math.hypot(endCell.x - goal.x, endCell.z - goal.z);
    const last = !route.reached && route.cells.length <= 2;
    let land: Vec3 | null = null;
    if (byCorner) land = null;
    else if (landWanted && Math.hypot(landWanted.x + 0.5 - endCell.x, landWanted.z + 0.5 - endCell.z) <= 2.6) land = new Vec3(Math.floor(landWanted.x), Math.floor(landWanted.y), Math.floor(landWanted.z));
    else if (!route.reached || landWanted) land = landingBeside(at, endCell, top, goal);
    const end = await ride(ctx, boat, route.cells, { land: (route.reached && !landWanted) || byCorner ? null : land, range: byCorner ? 1.5 : range }, top, Math.max(2000, deadline - Date.now()));
    way.lastEnd = end;
    way.rode += end.rode;
    way.corrections += end.corrections;
    way.landing = (route.reached && !landWanted) || byCorner ? null : land;
    note(bot, `leg ${way.legs}: ${end.outcome} after ${end.rode} blocks in ${(end.ticks / 20).toFixed(1)} s at ${fmt(end.state)}${way.landing ? `, the land at ${fmt(way.landing)}` : ""}${end.corrections ? `, ${end.corrections} corrections` : ""}`);
    if (end.outcome !== "blocked" && end.outcome !== "arrived") break;
    if (end.outcome === "arrived" && !byCorner && (route.reached || flatToTarget <= range)) break;
    // On toward the target in another leg while the last one got on.
    // mon1: a corner got to (or the zone's edge) goes on to the next leg, however short the ride to it was (a block at least).
    if ((end.rode < 4 && !(byCorner && end.outcome === "arrived" && end.rode >= 1)) || last || Date.now() > deadline) break;
  }
}

/** mount2: how a row in a boat the bot sits in ended. */
export interface SeatRow {
  /** Blocks rowed and the seconds it took. */
  rode: number;
  seconds: number;
  legs: number;
  /** How the last leg ended; "no_way": the boat floats on no water it can be rowed over. */
  outcome: RideEnd["outcome"] | "no_way";
  /** From the boat to the target on the map at the end. */
  left: number;
  /** The land the boat was driven against at the end (the rider's look turned to it), when the water ended short of the target. */
  landing: Vec3Like | null;
  corrections: number;
}

/**
 * mount2 (mount.ts, steer.ts): the boat the bot sits in the first seat of, afloat, rowed toward `target` (its column) as the
 * crossing rows its own (rideWay: the way over the surface in legs, an ocean monument's zone gone round). The bot stays in
 * it: where the water ends short of the target the boat is driven against the bank nearest it and the look turned to the
 * land, where a dismount sets the rider.
 */
export async function rowSeated(ctx: ActionContext, boat: Entity, target: { x: number; z: number }, options: { range?: number; timeoutMs?: number } = {}): Promise<SeatRow> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const at: BlockAt = (p) => bot.blockAt(p, false);
  const range = options.range ?? 1.5;
  const started = Date.now();
  const deadline = started + (options.timeoutMs ?? 120000);
  const left = (): number => Math.round(Math.hypot(boat.position.x - target.x, boat.position.z - target.z) * 10) / 10;
  const top = waterTopNear(at, boat.position);
  if (top === null) return { rode: 0, seconds: 0, legs: 0, outcome: "no_way", left: left(), landing: null, corrections: 0 };
  guardSneak(bot);
  const way = newWay(target);
  try {
    await rideWay(ctx, boat, way, top, range, deadline, null);
  } finally {
    // The seat is the ticker's again (mount.ts), unless the game took the bot out on the way (the ride cleared it then).
    stateOf(bot).riding = false;
  }
  const landing = way.lastEnd?.outcome === "landed" ? way.landing : null;
  if (landing && (bot as unknown as { vehicle?: Entity | null }).vehicle) {
    const yaw = yawToward(landing.x + 0.5 - boat.position.x, landing.z + 0.5 - boat.position.z);
    send(bot, "look", { yaw, pitch: 20, flags: { onGround: false, hasHorizontalCollision: false } });
    bot.entity.yaw = fromNotchianYaw(yaw);
    bot.entity.pitch = (-20 * Math.PI) / 180;
  }
  const result: SeatRow = {
    rode: Math.round(way.rode * 10) / 10,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    legs: way.legs,
    outcome: way.lastEnd?.outcome ?? "no_way",
    left: left(),
    landing: landing ? { x: landing.x, y: landing.y, z: landing.z } : null,
    corrections: way.corrections
  };
  note(bot, `rowed the boat sat in ${result.rode} blocks in ${result.seconds} s, ${result.outcome}, ${result.left} from the target${result.landing ? `, against the land at ${fmt(result.landing)}` : ""}`);
  return result;
}

/**
 * Across the water by boat toward `target` (its column): the boat set on the water beside the bot, got
 * into, rowed along the way planned over the surface (in legs of up to 72, without getting out between),
 * out onto the land at the end (or into the water where there is none), and the boat taken back. Throws
 * missing_item without a boat, failed when no boat could be set or got into (the boat taken back then).
 */
export async function rowTo(ctx: ActionContext, target: { x: number; z: number; y?: number | null }, options: RowOptions = {}): Promise<RowResult> {
  // 11o (z11b-s4): the hold on the boat's top this crossing may set is its own while it runs; one it leaves (cut before the
  // boat was broken) is no one's, and the reflexes end it (boatDrop.ts strandedOnBoat, offBoatTop).
  return holdingBoat(ctx.bot, () => row(ctx, target, options));
}

async function row(ctx: ActionContext, target: { x: number; z: number; y?: number | null }, options: RowOptions): Promise<RowResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const boatName = carriedBoat(bot);
  if (!boatName) throw new ActionError("missing_item", "no boat carried");
  if ((bot as unknown as { vehicle?: Entity | null }).vehicle) throw new ActionError("failed", "already riding something");
  const at: BlockAt = (p) => bot.blockAt(p, false);
  const range = options.range ?? 1.5;
  const started = Date.now();
  const deadline = started + (options.timeoutMs ?? 120000);
  const from = bot.entity.position.clone();
  const top = waterTopNear(at, from);
  if (top === null) throw new ActionError("not_found", "no water to set a boat on within 4");
  guardSneak(bot);
  // Under the surface: up first (the server's ray from eyes in the water meets the water at the eyes).
  if (holdsWater(at(eyePosition(bot).floored())) && !holdsWater(at(new Vec3(Math.floor(from.x), top + 1, Math.floor(from.z))))) {
    bot.setControlState("jump", true);
    try {
      await waitFor(ctx, () => !holdsWater(at(eyePosition(bot).floored())) && eyePosition(bot).y > top + 1.2, 4000, 50);
    } finally {
      bot.setControlState("jump", false);
    }
  }
  const clearRay = (a: Vec3, b: Vec3): boolean => {
    const d = b.minus(a);
    const len = d.norm();
    const hit = bot.world.raycast(a, d.scaled(1 / len), len - 0.05) as { position: Vec3 } | null;
    return !hit;
  };
  let spot = boatSpot(at, eyePosition(bot), bot.entity.position, top, target, clearRay);
  // 15e (rowKnobs.afloat): afloat in deep water the eyes bob about the water's top, and with them under its top by 0.3 no
  // point is taken (z15d-s4's own sea, the drill's fix: a leg after a take-back in the open sea swum, 123 s, no boat set): the
  // jump held and looked again, up to 3 s.
  if (!spot && rowKnobs.afloat && deepAt(bot)) {
    bot.setControlState("jump", true);
    try {
      spot = await waitFor(ctx, () => boatSpot(at, eyePosition(bot), bot.entity.position, top, target, clearRay), 3000, 100);
    } finally {
      bot.setControlState("jump", false);
    }
  }
  // 15e (rowKnobs.toTheEdge): none in reach from where it stands (on a bank 2.5 or more off the water: the boat's box fits
  // from the second row of water only, out of reach from there; the craft's table set down a step back, boatCraft.ts):
  // to the dry stand within 4 nearest it from which one is, then set from there.
  if (!spot && rowKnobs.toTheEdge && !holdsWater(at(bot.entity.position.floored()))) {
    const edge = edgeStand(at, bot.entity.position, top, target, clearRay);
    if (edge) {
      await runGoal(ctx, new goals.GoalBlock(edge.x, edge.y, edge.z), 5000, "to the water's edge for the boat").catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
      spot = boatSpot(at, eyePosition(bot), bot.entity.position, top, target, clearRay);
      if (spot) note(bot, `stepped to the water's edge at ${fmt(bot.entity.position)} to set the boat`);
    }
  }
  if (!spot) {
    // 15e: said in the trace too (goTo's crossing swallows the error and swims).
    note(bot, `no point to set the boat at from ${fmt(bot.entity.position)} (eyes ${fmt(eyePosition(bot))}, the water's top at y ${top})`);
    throw new ActionError("not_found", `no open water to set the boat on within reach of ${fmt(bot.entity.position)} (the water's top at y ${top})`);
  }
  // mon1 (monumentKnobs.endOut): the way's end out of an ocean monument's zone (wayEndOut). `target` stays the caller's.
  const way = newWay(target);
  wayEndOut(bot, way, top, spot);
  const goal = way.goal;
  // A way on the water that gets on toward the target (else the boat is not worth setting: a pond, a strait too narrow for it).
  const pre = boatRoute(at, spot, goal, top, range);
  const startLeft = Math.hypot(spot.x - goal.x, spot.z - goal.z);
  if (!pre || (!pre.reached && pre.left > startLeft - Math.min(6, Math.max(1, startLeft - 3)))) {
    throw new ActionError("unreachable", `no way on the water toward (${Math.floor(goal.x)}, ${Math.floor(goal.z)}) for a boat (1.375 wide): ${pre ? `the water it fits on ends ${pre.left} from there, ${Math.round(startLeft)} from where it would be set` : "it does not fit where it would be set"}`);
  }
  const before = boatCount(bot);
  const boat = await placeOnWater(ctx, boatName, spot);
  const hitsAt = { n: 0 };
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth) hitsAt.n++;
    lastHealth = bot.health;
  };
  let mounted = false;
  let cut = false;
  let out: RowResult["out"] = "water";
  let rideStarted = 0;
  let rideSeconds = 0;
  try {
    await mount(ctx, boat).catch(async (error: unknown) => {
      // 15e (rowKnobs.afloat): set from deep water, the boat came down out of the hand's reach (the bot moved while it was set;
      // the drill on z15d-s4's sea: "set oak_boat on the water", then "left the boat (the ride failed)", the leg swum): a few
      // strokes to it, as a player swims to his boat, and in.
      if (!rowKnobs.afloat || !(error instanceof ActionError) || error.code !== "unreachable" || !holdsWater(at(bot.entity.position.floored()))) throw error;
      const near = await swimToBoat(ctx, boat);
      note(bot, `the boat ${near ? "swum to" : "not reached"} from ${fmt(bot.entity.position)} (${error.message})`);
      await mount(ctx, boat);
    });
    mounted = true;
    rideStarted = Date.now();
    bot.on("health", onHealth);
    note(bot, `in the boat at ${fmt(boat.position)}, toward ${fmt({ x: target.x, y: top, z: target.z })}`);
    await rideWay(ctx, boat, way, top, range, deadline, options.land);
  } catch (error) {
    // 13f: a ride cut (a reflex, the program's end) or failed: out of the boat below, the boat left noted for the fetch (boatBack.ts).
    cut = true;
    throw error;
  } finally {
    bot.removeListener("health", onHealth);
    if (mounted && bot.entities[boat.id] && ((bot as unknown as { vehicle?: Entity | null }).vehicle || stateOf(bot).riding)) {
      // mon1 (monumentKnobs.endOut): never out of the boat in an ocean monument's zone, whatever ended the ride (a cut, its time).
      if (monumentKnobs.endOut) await rideOutOfZone(ctx, boat, top).catch(() => false);
      rideSeconds = (Date.now() - rideStarted) / 1000;
      const landing = way.landing;
      out = await getOutOnWater(ctx, boat, landing ? { x: landing.x + 0.5, y: landing.y, z: landing.z + 0.5 } : null).catch(() => "water" as const);
    } else if (mounted) rideSeconds = (Date.now() - rideStarted) / 1000;
    if (cut) boatBackOrLeft(bot, boat, before, ctx.signal.aborted ? "the ride cut" : "the ride failed");
  }
  // The boat back, then out of the water where the bot is in it.
  let boatBack = false;
  // 13f, the owner's word (after every ride the boat is picked up again): what the take-back left (cut, not broken, its
  // drop not reached) noted to be fetched when it is safe (boatDrop.ts leaveBoatBehind, boatBack.ts), with why.
  let leftWhy = "its drop not reached";
  if (bot.entities[boat.id]) {
    boatBack = await takeBack(ctx, boat, before, () => {
      const may = !ctx.signal.aborted && (typeof options.swimForDrop === "function" ? options.swimForDrop() : options.swimForDrop !== false);
      if (!may) leftWhy = "no swim for its drop now (drowned near)";
      return may;
    }).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") {
        boatBackOrLeft(bot, boat, before, "the take-back cut");
        throw error;
      }
      // 15e: what failed said in the trace (the line's TypeError was swallowed here unsaid).
      note(bot, `the take-back failed: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
      return false;
    });
  } else boatBack = boatCount(bot) >= before;
  if (!boatBack) boatBackOrLeft(bot, boat, before, bot.entities[boat.id] ? "it did not break" : leftWhy);
  // 15e (boatBackKnobs.fetchAtOnce): what the take-back left, fetched at once when it is safe, before the walk goes on.
  if (!boatBack && boatBackKnobs.fetchAtOnce && !ctx.signal.aborted) boatBack = await fetchLeftAtOnce(ctx, boat, before);
  if (!mounted) throw new ActionError("failed", `could not get into the boat at ${fmt(boat.position)}${boatBack ? " (the boat taken back)" : ""}`);
  const { landing, lastEnd, legs, rode, corrections } = way;
  if (holdsWater(bot.blockAt(bot.entity.position.floored())) || holdsWater(bot.blockAt(bot.entity.position.offset(0, 1, 0).floored()))) {
    const toward = landing ? { x: landing.x + 0.5, y: landing.y, z: landing.z + 0.5 } : { x: target.x, y: top + 1, z: target.z };
    const { outOfWater } = await import("./swim");
    const climbed = await outOfWater(ctx, toward).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      return null;
    });
    if (climbed) note(bot, climbed);
  }
  const result: RowResult = {
    rode: Math.round(rode * 10) / 10,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    rideSeconds: Math.round(rideSeconds * 10) / 10,
    from: { x: Math.round(from.x * 10) / 10, y: Math.round(from.y * 10) / 10, z: Math.round(from.z * 10) / 10 },
    to: { x: Math.round(bot.entity.position.x * 10) / 10, y: Math.round(bot.entity.position.y * 10) / 10, z: Math.round(bot.entity.position.z * 10) / 10 },
    outcome: lastEnd?.outcome ?? "stopped",
    legs,
    out,
    landing: landing ? { x: landing.x, y: landing.y, z: landing.z } : null,
    boatBack,
    hits: hitsAt.n,
    corrections
  };
  note(bot, `rowed ${result.rode} blocks in ${result.rideSeconds} s (${result.seconds} s in all), ${result.outcome}, out ${result.out}${result.boatBack ? ", the boat back" : ", the boat NOT back"}${result.hits ? `, ${result.hits} hits in the boat` : ""}`);
  return result;
}

/**
 * Whether goTo takes the boat across (7m): a boat carried, no reflex steering the bot (the flight from
 * drowned takes its own), not riding, and a stretch of open water of BOAT_ACROSS_FROM or more on the
 * straight line (its length given), with water to set the boat on at hand.
 */
export function boatAcrossHelps(bot: Bot, waterRunLength: number, reacting: boolean): boolean {
  if (reacting || waterRunLength < BOAT_ACROSS_FROM || !carriedBoat(bot)) return false;
  if ((bot as unknown as { vehicle?: Entity | null }).vehicle) return false;
  return waterTopNear((p) => bot.blockAt(p, false), bot.entity.position) !== null;
}
