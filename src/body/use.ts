import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { sleep, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { pickUpNewDrops } from "./blocks";
import { blockProperties } from "./observe";
import { equipUnlocked, findCarried, gained } from "./items";
import { requireItem } from "./knowledge";
import { lavaReachesBot } from "./lavaPour";
import { pourDrownsWhy } from "./waterPour";
import { holdsWater } from "./breathing";
import { defaultNavTimeout, eyePosition, requirePos, roundPos, runGoal, stopNavigation } from "./nav";
import { blockSight, eyesOf } from "./vanilla";
import { followEntity, stopFollowing } from "./cosmetics";
import { spawnPlaceRefusal } from "./spawnCell";
import { pearlThrowRefusalOf, PEARLS_KEPT } from "./pearlsKept";
import { readEye, startColumn, STRONGHOLD_FLOOR, STRONGHOLD_TOP, type EyeFlight, type XZ } from "./strongholdPlan";

const AIR = new Set(["air", "cave_air", "void_air"]);
const LIQUIDS = new Set(["water", "lava"]);
/** Cells a poured liquid or a fire may go into. */
const OPEN = new Set([...AIR, "water", "lava", "fire", "short_grass", "tall_grass", "fern", "large_fern", "snow", "dead_bush"]);
const IGNITERS = new Set(["flint_and_steel", "fire_charge"]);
/** How far around the target the result looks for changed blocks: a pour reaches the whole pool edge. */
const DIFF_RADIUS = 4;
/** Survival block interaction range; buckets aim by ray, so the target must be closer than this. */
const USE_REACH = 4.5;

const NEIGHBOURS = [new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0)];

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

export interface UseOnResult {
  used: string;
  position: Vec3Like;
  /** The block at the position before and after. */
  before: string;
  after: string;
  /** What the used item became: a water_bucket turns into a bucket, a bucket into a lava_bucket. Null if used up. */
  item: { before: string; after: string | null };
  /** Every block within 4 blocks that changed, by kind of change: { "lava -> obsidian": 6 }. */
  changed: Record<string, number>;
  /** The target block's state before and after, when it changed: an eye put into an end portal frame turns eye false to true. */
  properties?: { before: Record<string, unknown>; after: Record<string, unknown> };
}

type Snapshot = Map<string, string>;

function snapshot(bot: Bot, centre: Vec3): Snapshot {
  const out: Snapshot = new Map();
  for (let dx = -DIFF_RADIUS; dx <= DIFF_RADIUS; dx++) {
    for (let dy = -DIFF_RADIUS; dy <= DIFF_RADIUS; dy++) {
      for (let dz = -DIFF_RADIUS; dz <= DIFF_RADIUS; dz++) {
        const p = centre.offset(dx, dy, dz);
        out.set(`${p.x},${p.y},${p.z}`, bot.blockAt(p)?.name ?? "unloaded");
      }
    }
  }
  return out;
}

function diff(before: Snapshot, after: Snapshot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, was] of before) {
    const now = after.get(key);
    if (!now || now === was) continue;
    const change = `${AIR.has(was) ? "air" : was} -> ${AIR.has(now) ? "air" : now}`;
    if (change === "air -> air") continue;
    out[change] = (out[change] ?? 0) + 1;
  }
  return out;
}

/** 10t: how long water the bot poured with useOn is left alone by the body's bucket fill (bucketFill.ts). */
export const OWN_POUR_KEEP_MS = 600_000;
const ownPours = new WeakMap<Bot, Map<string, number>>();

/** 10t: notes a cell the bot poured water into (useOn does, after the pour); the latest 64 kept. */
export function notePoured(bot: Bot, cell: Vec3Like, now = Date.now()): void {
  let m = ownPours.get(bot);
  if (!m) ownPours.set(bot, (m = new Map()));
  const k = `${cell.x},${cell.y},${cell.z}`;
  m.delete(k);
  m.set(k, now);
  // The oldest go first: a few dozen pours are all that matter.
  if (m.size > 64) m.delete(m.keys().next().value as string);
}

/** 10t: whether the bot poured water into this cell itself with useOn within OWN_POUR_KEEP_MS (the model's pour, a build's pond). */
export function pouredLately(bot: Bot, cell: Vec3Like, now = Date.now()): boolean {
  const at = ownPours.get(bot)?.get(`${cell.x},${cell.y},${cell.z}`);
  return at !== undefined && now - at < OWN_POUR_KEEP_MS;
}

function isSource(block: Block): boolean {
  const level = (block.getProperties?.() as { level?: number | string } | undefined)?.level;
  return Number(level ?? 0) === 0;
}

function solid(block: Block | null): block is Block {
  return Boolean(block && block.boundingBox === "block" && !LIQUIDS.has(block.name));
}

/** How far round flowing liquid its source is looked for (a source flows 7 blocks on the level, water). */
const SOURCE_SEARCH = 8;

/**
 * 11f: the nearest source block of the same liquid within SOURCE_SEARCH of a flowing one, at its level or up to 2
 * above (the flow runs down from it), or null. g3few-s2: the model tried the bucket at the nearest water it found, the
 * flowing rim of the clutch's spill 8 blocks from its source, and was told only that it was flowing.
 */
export function sourceNear(blockAt: (p: Vec3) => Block | null, flowing: Vec3, liquid: string): Vec3 | null {
  let best: { p: Vec3; d: number } | null = null;
  for (let dy = 0; dy <= 2; dy++) {
    for (let dx = -SOURCE_SEARCH; dx <= SOURCE_SEARCH; dx++) {
      for (let dz = -SOURCE_SEARCH; dz <= SOURCE_SEARCH; dz++) {
        const d = Math.abs(dx) + Math.abs(dz) + dy;
        if (d === 0 || d > SOURCE_SEARCH || (best && d >= best.d)) continue;
        const p = flowing.offset(dx, dy, dz);
        const b = blockAt(p);
        if (b?.name === liquid && isSource(b)) best = { p, d };
      }
    }
  }
  return best?.p ?? null;
}

/** Points on a face of `block` (centre first, then towards its corners), for a ray to aim at. */
function facePoints(block: Vec3, normal: Vec3): Vec3[] {
  const centre = block.offset(0.5 + normal.x * 0.5, 0.5 + normal.y * 0.5, 0.5 + normal.z * 0.5);
  const [u, v] = normal.y !== 0 ? [new Vec3(1, 0, 0), new Vec3(0, 0, 1)] : normal.x !== 0 ? [new Vec3(0, 1, 0), new Vec3(0, 0, 1)] : [new Vec3(1, 0, 0), new Vec3(0, 1, 0)];
  const out = [centre];
  for (const [a, b] of [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) out.push(centre.plus(u.scaled(a)).plus(v.scaled(b)));
  return out;
}

const blocksRay = (b: Block): boolean => b.boundingBox === "block" && !LIQUIDS.has(b.name);

/** True when nothing solid lies between the eyes and `point` (the cell `inside` itself may be entered). */
function clearRay(bot: Bot, point: Vec3, stopAt: Vec3 | null): boolean {
  const eye = eyePosition(bot);
  const distance = eye.distanceTo(point);
  if (distance > USE_REACH) return false;
  const hit = bot.world.raycast(eye, point.minus(eye).normalize(), distance + (stopAt ? 0.5 : -0.01), blocksRay);
  return stopAt ? Boolean(hit && hit.position.equals(stopAt)) : !hit;
}

/** A point on a solid neighbour's face that looks into the target, which the server's ray will hit. */
function visibleFace(bot: Bot, target: Vec3): { support: Vec3; point: Vec3 } | null {
  const eye = eyePosition(bot);
  for (const n of NEIGHBOURS) {
    const support = target.minus(n);
    if (!solid(bot.blockAt(support))) continue;
    for (const point of facePoints(support, n)) {
      const toEye = eye.minus(point);
      // The eyes must be on the target's side of that face.
      if (toEye.x * n.x + toEye.y * n.y + toEye.z * n.z <= 0.05) continue;
      if (clearRay(bot, point, support)) return { support, point };
    }
  }
  return null;
}

/** A point of the liquid in the target cell that the eyes see past every solid block: the surface first, then its sides. */
function liquidPoint(bot: Bot, target: Vec3): Vec3 | null {
  const surface = target.offset(0.5, 0.8, 0.5);
  const candidates = [surface, ...facePoints(target, new Vec3(0, 1, 0)).map((p) => p.offset(0, -0.2, 0))];
  for (const side of NEIGHBOURS.slice(1, 5)) candidates.push(target.offset(0.5 + side.x * 0.45, 0.5, 0.5 + side.z * 0.45));
  return candidates.find((p) => clearRay(bot, p, null)) ?? null;
}

/**
 * Uses a carried item on a block: fills a bucket from a water or lava source, pours a bucket
 * into an open cell, lights a fire (or a portal) with flint and steel. Any other item is used
 * on the block at the position as a right click would (bone meal, a hoe). Walks within reach
 * first. The result says what the position held before and after, what the item became and
 * every block nearby that changed with it, e.g. lava that turned into obsidian.
 */
export async function useOn(ctx: ActionContext, itemName: unknown, position: Vec3Like): Promise<UseOnResult> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, itemName);
  const pos = requirePos(position, "useOn position").floored();
  if (!findCarried(bot, item.name)) {
    throw new ActionError("missing_item", `no ${item.name} in the inventory`, { item: item.name });
  }
  // 9g: a pearl used on a block counts as a throw (a player's click throws it when the block takes nothing).
  keepPearls(bot, item.name);
  const target = (): Block => {
    const block = bot.blockAt(pos);
    if (!block) throw new ActionError("not_found", `the position ${fmt(pos)} is not loaded; go closer first`);
    return block;
  };
  const dimension = normalizeDimension(bot.game?.dimension);
  const first = target();
  // ct47: a full bucket clicked on an empty cauldron fills it, as a player's click does: a use of that block, not a pour into a cell.
  const intoVessel = first.name === "cauldron" && (item.name === "water_bucket" || item.name === "lava_bucket");
  const kind: "fill" | "pour" | "light" | "other" =
    item.name === "bucket" ? "fill" : (item.name === "water_bucket" || item.name === "lava_bucket") && !intoVessel ? "pour" : IGNITERS.has(item.name) ? "light" : "other";

  // Refuse what cannot work before walking anywhere.
  if (kind === "fill" && (!LIQUIDS.has(first.name) || !isSource(first))) {
    const source = LIQUIDS.has(first.name) ? sourceNear((p) => bot.blockAt(p), pos, first.name) : null;
    throw new ActionError(
      "invalid_argument",
      LIQUIDS.has(first.name)
        ? `the ${first.name} at ${fmt(pos)} is flowing; a bucket only takes a source block${source ? `: its source is at ${fmt(source)}` : `, and no source of it is within ${SOURCE_SEARCH} blocks`}`
        : `${fmt(pos)} holds ${first.name}, not water or lava`,
      source ? { source: { x: source.x, y: source.y, z: source.z } } : undefined
    );
  }
  if ((kind === "pour" || kind === "light") && !OPEN.has(first.name)) {
    throw new ActionError("cannot_place", `${fmt(pos)} is occupied by ${first.name}; ${kind === "pour" ? "pour" : "light the fire"} into an open cell`, { occupiedBy: first.name });
  }
  // 6e: no fluid into the spawn point's room either (spawnCell.ts).
  const spawnRoom = kind === "pour" ? spawnPlaceRefusal(bot, pos) : null;
  if (spawnRoom) throw new ActionError("cannot_place", spawnRoom, { position: { x: pos.x, y: pos.y, z: pos.z } });
  if (kind === "pour" && item.name === "water_bucket" && dimension === "the_nether") {
    throw new ActionError("failed", "water evaporates in the_nether; a water bucket cannot be emptied here");
  }
  if ((kind === "pour" || kind === "light") && !NEIGHBOURS.some((n) => solid(bot.blockAt(pos.minus(n))))) {
    throw new ActionError(
      "cannot_place",
      `nothing solid touches ${fmt(pos)} to ${kind === "pour" ? "pour against (a liquid is no support: aimed at, the ray goes through it)" : "light a fire on"}; use an open cell on solid ground, e.g. beside the lava rather than above it`
    );
  }

  // Get to where the needed face (or the liquid) is in sight and in reach.
  const ready = (): boolean =>
    kind === "fill" ? liquidPoint(bot, pos) !== null : kind === "other" ? eyePosition(bot).distanceTo(pos.offset(0.5, 0.5, 0.5)) <= USE_REACH - 0.5 && "sight" in blockSight(bot.world, eyesOf(bot), pos) : visibleFace(bot, pos) !== null;
  if (!ready()) {
    // Walking closer, not a goal that looks for a line of sight: those dig pits and holes to find one.
    const goal =
      kind === "pour" || kind === "light"
        ? new goals.GoalPlaceBlock(pos, bot.world, { range: USE_REACH - 1, LOS: true } as unknown as ConstructorParameters<typeof goals.GoalPlaceBlock>[2])
        : new goals.GoalNear(pos.x, pos.y, pos.z, 2);
    try {
      await runGoal(ctx, goal, defaultNavTimeout(bot.entity.position.distanceTo(pos)), `get in reach of ${fmt(pos)}`);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted" || ready()) throw error;
      // GoalPlaceBlock is picky about where it may stand; close by is often enough.
      await runGoal(ctx, new goals.GoalNear(pos.x, pos.y, pos.z, 2), defaultNavTimeout(bot.entity.position.distanceTo(pos)), `get in reach of ${fmt(pos)}`);
    }
    if (!ready()) {
      throw new ActionError("unreachable", `cannot see ${kind === "fill" ? "the liquid" : kind === "other" ? "the block" : kind === "light" ? "a face to light a fire on" : "a face to pour against"} at ${fmt(pos)} from anywhere close; stand where the view is free`);
    }
  }

  const before = snapshot(bot, pos);
  const blockBefore = target().name;
  const stateOf = (): Record<string, unknown> => ({ ...(blockProperties(target()) ?? {}) });
  const propertiesBefore = stateOf();
  const heldBefore = item.name;
  const countOf = (name: string): number => bot.inventory.slots.reduce((sum, slot, i) => sum + (i >= 5 && slot?.name === name ? slot.count : 0), 0);
  const carriedBefore = countOf(item.name);
  const inventoryBefore = countInventory(bot.inventory.slots);

  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, item.name);
    stopNavigation(bot);
    if (kind === "fill") {
      const point = liquidPoint(bot, pos);
      if (!point) throw new ActionError("unreachable", `cannot see the liquid at ${fmt(pos)} from here`);
      await bot.lookAt(point, true);
      bot.activateItem();
    } else if (kind === "pour") {
      // 5i: never lava onto the bot itself (lavaPour.ts), checked where it stands when it pours.
      const feet = bot.entity.position.floored();
      if (item.name === "lava_bucket" && lavaReachesBot(pos, feet, (p) => OPEN.has(bot.blockAt(new Vec3(p.x, p.y, p.z))?.name ?? "stone"))) {
        // 12u (z11v-s6): the word was "stand 2 or more blocks off"; the model stood 2.5 off and the lava's run along the floor (3
        // cells in the overworld) came into its cell. The refusal itself as before (5i), its word what the run reaches.
        throw new ActionError("cannot_place", `lava poured at ${fmt(pos)} would flow onto you at ${fmt(feet)}: over a floor lava runs ${/nether/.test(String(bot.game?.dimension ?? "")) ? 7 : 3} cells from where it is poured, so stand further off than that along the floor (or higher up, or behind a block), or pour into a cell walled on your side`);
      }
      // 11o (z11b-s4, waterPour.ts): never water into its own head with no way for the eyes up into air.
      if (item.name === "water_bucket") {
        const eyes = eyePosition(bot).floored();
        const name = (p: Vec3Like): string => bot.blockAt(new Vec3(p.x, p.y, p.z))?.name ?? "stone";
        const drowns = pourDrownsWhy({
          target: pos,
          eyes,
          eyesInWater: holdsWater(bot.blockAt(eyes)),
          airOverEyes: AIR.has(name(eyes.offset(0, 1, 0))),
          bodyMoves: bot.physicsEnabled,
          open: (p) => OPEN.has(name(p)) && name(p) !== "lava"
        });
        if (drowns) throw new ActionError("cannot_place", drowns, { eyes: { x: eyes.x, y: eyes.y, z: eyes.z } });
      }
      const face = visibleFace(bot, pos);
      if (!face) throw new ActionError("cannot_place", `no face next to ${fmt(pos)} is in sight from (${bot.entity.position.floored()}); stand elsewhere`);
      await bot.lookAt(face.point, true);
      bot.activateItem();
    } else if (kind === "light") {
      // Clicked on a face the eyes see, as a player lights a fire: not the underside of a block from above.
      const face = visibleFace(bot, pos);
      const support = face ? bot.blockAt(face.support) : null;
      if (!face || !support) throw new ActionError("cannot_use", `no face next to ${fmt(pos)} to light a fire on is in sight from (${bot.entity.position.floored()}); stand elsewhere`);
      await bot.activateBlock(support, pos.minus(face.support));
    } else {
      await bot.activateBlock(target(), eyePosition(bot).minus(pos.offset(0.5, 0.5, 0.5)).y > 0 ? new Vec3(0, 1, 0) : new Vec3(0, -1, 0));
    }
  });

  // The block changes first; the item in the hand follows a tick later.
  await waitFor(ctx, () => target().name !== blockBefore || countOf(heldBefore) < carriedBefore || JSON.stringify(stateOf()) !== JSON.stringify(propertiesBefore), 2000, 50);
  // Liquids spread and portals form over the next ticks; wait until the area stops changing.
  let last = snapshot(bot, pos);
  for (let quiet = 0, tries = 0; quiet < 3 && tries < 20; tries++) {
    await sleep(ctx, 250);
    const now = snapshot(bot, pos);
    quiet = Object.keys(diff(last, now)).length === 0 ? quiet + 1 : 0;
    last = now;
  }
  const after = target().name;
  // What the used item became, read from the inventory: the water_bucket that a bucket turned into, or the item itself.
  const usedUp = countOf(heldBefore) < carriedBefore;
  const itemAfter = usedUp ? Object.keys(gained(inventoryBefore, countInventory(bot.inventory.slots)))[0] ?? null : heldBefore;
  const changed = diff(before, last);
  const propertiesAfter = stateOf();
  const stateChanged = JSON.stringify(propertiesAfter) !== JSON.stringify(propertiesBefore);
  if (Object.keys(changed).length === 0 && countOf(heldBefore) >= carriedBefore && !stateChanged) {
    throw new ActionError("failed", `using ${item.name} on ${fmt(pos)} changed nothing; it still holds ${after}`);
  }
  // 10t: water poured on purpose (the model's, a build's pond) is not what the body's bucket fill takes back (bucketFill.ts).
  if (heldBefore === "water_bucket" && usedUp) notePoured(bot, pos);
  return {
    ...(stateChanged ? { properties: { before: propertiesBefore, after: propertiesAfter } } : {}),
    used: item.name,
    position: { x: pos.x, y: pos.y, z: pos.z },
    before: AIR.has(blockBefore) ? "air" : blockBefore,
    after: AIR.has(after) ? "air" : after,
    item: { before: heldBefore, after: itemAfter ?? null },
    changed
  };
}

export interface ThrownEye {
  /** Where the eye was first seen and where it was last seen. */
  from: Vec3Like;
  to: Vec3Like;
  /** Horizontal unit vector of its flight: the stronghold lies that way. */
  direction: { x: number; z: number };
  /** The same as a compass heading in degrees: 0 north (-z), 90 east (+x), 180 south, 270 west. */
  heading: number;
  /** "dropped": it fell back as an item (and was picked up if it could be reached); "broke": it shattered. */
  outcome: "dropped" | "broke";
  pickedUp: boolean;
  /** Where a dropped eye lies that the bot could not pick up. */
  lyingAt?: Vec3Like;
  /**
   * 12e: the eye went to the stronghold's own point, 12 or nearer across (vanilla aims it there then, at y 0, so from
   * above y 0 it dives): that point (its start chunk's north-west corner), the start's staircase column, and the words.
   */
  dive?: { at: XZ; start: XZ; text: string };
}

export interface UseItemResult {
  used: string;
  /** What the used item became: null when used up (a thrown pearl or eye). */
  item: { before: string; after: string | null };
  /** For an eye of ender: its flight. */
  eye?: ThrownEye;
  /** Items gained and lost by the use, after picking up. */
  gained: Record<string, number>;
  lost: Record<string, number>;
}

const EYE_ENTITY = "eye_of_ender";
/** An eye flies for 80 ticks before it drops or breaks. */
const EYE_FLIGHT_MS = 6000;
/** Walks to a dropped eye before it is left where it lies. */
const EYE_PICKUP_ATTEMPTS = 3;

/**
 * 15d (the owner, 2026-12-01, translated): "when throwing eyes of ender the agent also looks at the eye after it is
 * thrown; this is pure cosmetics, since the agent gets the information from the server anyway and can compute it, but
 * it looks nicer, i.e. it is vanilla movement." Every eye goes through useItemTraced (the search's throws and its one
 * eye at the column, strongholdSearch.ts throwEye; the model's mc.useItem, useItemChecked), and there, once the eye is
 * seen flying, the presenter (cosmetics.ts followEntity) turns the look the server and a watcher see after it until it
 * is gone or the flight's watch ends. Nothing here waits on it or reads it: where the eye goes, its flight as read, the
 * timing and the eye lock stay as they were. `follow` false: no follow (the look as before 15d).
 */
export const eyeLookKnobs = { follow: true };

/** 9g: in an End run before the End, an ender pearl's throw that would leave fewer than PEARLS_KEPT (eyes counted) is refused, with why. */
function keepPearls(bot: Bot, item: string): void {
  if (item !== "ender_pearl") return;
  const inventory = countInventory(bot.inventory.slots);
  const pearls = inventory.ender_pearl ?? 0;
  const eyes = inventory.ender_eye ?? 0;
  const refusal = pearlThrowRefusalOf(bot, pearls, eyes);
  if (!refusal) return;
  bot.emit("pearl_kept" as never, refusal as never);
  throw new ActionError("missing_item", `ender_pearl ${refusal}`, { item: "ender_pearl", kept: PEARLS_KEPT, pearls, eyes });
}

function lost(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, count] of Object.entries(before)) {
    const diff = count - (after[name] ?? 0);
    if (diff > 0) out[name] = diff;
  }
  return out;
}

/**
 * Uses a carried item in the air with a short right click (150 ms) at nothing: that throws an
 * eye of ender, an ender pearl or a snowball. It is too short to eat or drink (mc.eat does that).
 * `toward` sets where the bot looks first (a pearl flies there). For an eye of ender the result
 * says which way it flew and whether it came back as an item, which the bot then picks up.
 */
export async function useItem(ctx: ActionContext, itemName: unknown, options: { toward?: Vec3Like } = {}): Promise<UseItemResult> {
  return (await useItemTraced(ctx, itemName, options)).result;
}

/**
 * 12e: useItem with an eye's flight unrounded (its first and last seen positions), for the stronghold search's lines;
 * `onFlight` has it as soon as the eye has flown, before the pickup (a reflex that cuts the walk to it loses no line).
 */
export async function useItemTraced(ctx: ActionContext, itemName: unknown, options: { toward?: Vec3Like; onFlight?: (flight: EyeFlight) => void } = {}): Promise<{ result: UseItemResult; flight?: EyeFlight }> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, itemName);
  if (!findCarried(bot, item.name)) {
    throw new ActionError("missing_item", `no ${item.name} in the inventory`, { item: item.name });
  }
  keepPearls(bot, item.name);
  const before = countInventory(bot.inventory.slots);
  const knownDrops = new Set(Object.values(bot.entities).filter((e) => e.name === "item").map((e) => e.id));
  const isEye = item.name === "ender_eye";
  let eye: { entity: { id: number; position: Vec3 }; path: Vec3[] } | null = null;
  const onSpawn = (entity: { id: number; name?: string; position: Vec3 }): void => {
    if (isEye && !eye && entity.name === EYE_ENTITY && entity.position.distanceTo(bot.entity.position) < 4) eye = { entity, path: [entity.position.clone()] };
  };
  bot.on("entitySpawn", onSpawn);
  try {
    await ctx.hand.run(async () => {
      await equipUnlocked(ctx, item.name);
      stopNavigation(bot);
      if (options.toward) {
        await bot.lookAt(requirePos(options.toward, "useItem toward"), true);
      } else if (isEye) {
        // Straight ahead and a little up; the eye picks its own way.
        await bot.look(bot.entity.yaw, 0.2, true);
      }
      await sleep(ctx, 60);
      bot.activateItem();
      await sleep(ctx, 150);
      bot.deactivateItem();
    });
    if (isEye) {
      await waitFor(ctx, () => eye, 2000, 50);
      if (!eye) throw new ActionError("failed", "threw the eye of ender but saw no eye fly; in the End or a world without strongholds it does not fly");
      const flying = eye as { entity: { id: number; position: Vec3 }; path: Vec3[] };
      const ends = Date.now() + EYE_FLIGHT_MS;
      // 15d: the sent look after the eye while it flies (the presenter's; false when it is off).
      const following = eyeLookKnobs.follow && followEntity(bot, flying.entity.id, "a thrown eye");
      try {
        while (Date.now() < ends && bot.entities[flying.entity.id]) {
          flying.path.push(flying.entity.position.clone());
          await sleep(ctx, 100);
        }
      } finally {
        if (following) stopFollowing(bot, flying.entity.id, "the flight's watch over");
      }
    } else {
      await sleep(ctx, 800);
    }
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }

  let thrown: ThrownEye | undefined;
  let flight: EyeFlight | undefined;
  if (eye) {
    const { path } = eye as { path: Vec3[] };
    const from = path[0];
    const to = path[path.length - 1];
    try {
      options.onFlight?.({ from: { x: from.x, y: from.y, z: from.z }, to: { x: to.x, y: to.y, z: to.z } });
    } catch {
      // the caller's note only
    }
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz) || 1;
    // A dropped eye is an item entity that appears where the eye was last.
    const dropped = await waitFor(
      ctx,
      () => Object.values(bot.entities).find((e) => e.name === "item" && !knownDrops.has(e.id) && e.position.distanceTo(to) < 3 && e.getDroppedItem?.()?.name === "ender_eye"),
      1500,
      100
    );
    let pickedUp = false;
    let lyingAt: Vec3Like | undefined;
    if (dropped) {
      const had = countInventory(bot.inventory.slots).ender_eye ?? 0;
      // It drops from where it hovered; walking to it in the air would build a tower. Wait until it lies
      // on a block. (Items get a position update only once a second, so "not moving" proves nothing.)
      await waitFor(
        ctx,
        () => {
          if (!bot.entities[dropped.id]) return true;
          const below = bot.blockAt(dropped.position.offset(0, -0.2, 0));
          return Boolean(below && below.boundingBox === "block" && dropped.position.y - Math.floor(dropped.position.y) < 0.3);
        },
        5000,
        100
      );
      // A walk to it can end early: in 2 of 50 throws in the test arena the eye lay on the floor 10
      // blocks off and the bot stopped walking after a second, and one failed walk is final for
      // pickUpNewDrops. Go again while it lies there.
      for (let attempt = 0; attempt < EYE_PICKUP_ATTEMPTS && !pickedUp && bot.entities[dropped.id]; attempt++) {
        await pickUpNewDrops(ctx, dropped.position.clone(), knownDrops);
        pickedUp = (countInventory(bot.inventory.slots).ender_eye ?? 0) > had;
      }
      if (!pickedUp && bot.entities[dropped.id]) lyingAt = roundPos(dropped.position);
    }
    const heading = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
    flight = { from: { x: from.x, y: from.y, z: from.z }, to: { x: to.x, y: to.y, z: to.z } };
    const reading = readEye(flight);
    thrown = {
      from: { x: Math.round(from.x * 10) / 10, y: Math.round(from.y * 10) / 10, z: Math.round(from.z * 10) / 10 },
      to: { x: Math.round(to.x * 10) / 10, y: Math.round(to.y * 10) / 10, z: Math.round(to.z * 10) / 10 },
      direction: { x: Math.round((dx / length) * 1000) / 1000, z: Math.round((dz / length) * 1000) / 1000 },
      heading: Math.round(heading),
      outcome: dropped ? "dropped" : "broke",
      pickedUp,
      ...(lyingAt ? { lyingAt } : {}),
      ...(reading.near ? { dive: diveOf(reading.near, flight) } : {})
    };
  }
  const after = countInventory(bot.inventory.slots);
  const result: UseItemResult = {
    used: item.name,
    item: { before: item.name, after: (after[item.name] ?? 0) > 0 ? item.name : null },
    ...(thrown ? { eye: thrown } : {}),
    gained: gained(before, after),
    lost: lost(before, after)
  };
  return { result, ...(flight ? { flight } : {}) };
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

/**
 * 12e: an eye that went to the stronghold's own point, said (pure). z11f-s5r's eye at 5 h 29 min dove from y 26.9 to
 * 14.8 onto (3680, 11376) and the model read it as a bearing "southeast and lower": the dive was not named.
 */
export function diveOf(at: XZ, flight: EyeFlight): NonNullable<ThrownEye["dive"]> {
  const start = startColumn(at);
  const dove = flight.to.y < flight.from.y - 1;
  const how = dove ? `dove (y ${tenth(flight.from.y)} to ${tenth(flight.to.y)})` : "went";
  return {
    at,
    start,
    text: `the eye ${how} to (${at.x}, ${at.z}): the stronghold's own point, 12 blocks or nearer across (vanilla aims an eye there then), the north-west corner of the chunk its start stands in; the start, a spiral staircase 5 by 5, is 2 to 6 blocks east and south of it: dig a staircase down at (${start.x}, ${start.z}). Its height is not in the eye's (a stronghold lies between y ${STRONGHOLD_FLOOR} and ${STRONGHOLD_TOP}); mc.findStronghold() goes down there itself`
  };
}
