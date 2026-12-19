import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { MAX_BLOCK_SEARCH, snapshotFromBot, type Vec3Like, type WorldState } from "../core/worldState";
import { biomeAt } from "./biome";
import { ActionError } from "./errors";
import { compassDirection, heardSounds } from "./hearing";
import { requireBlockIds } from "./knowledge";
import { working } from "./lag";
import { AIR, MAX_BLOCK_TYPES, SCAN_HORIZONTAL, SCAN_VERTICAL, blockAt, findBlocks, nearbyEntities, observe, type BlockAtResult, type BlockInfo, type EntityInfo, type EntityKind, type F3Info, type Observation } from "./observe";
import { sectionsThatMayHold } from "./findBlocks";
import { lavaNote } from "./lavaKind";
import { blockInSight, cachedVisibleSurface, cellInfo, entityInSight, eyePosition, viewDistance, visibleSurfaceOf, type SeenCell } from "./sight";

/**
 * What the agent may perceive (phase 5g), as a setting.
 *
 * - `open`: as before 5g. `mc.findBlocks` scans the loaded chunks through walls (up to 128 blocks),
 *   `mc.nearbyEntities` lists every entity the server sent, the observation counts the blocks around
 *   through walls. Two settings: `radius` caps findBlocks and nearbyEntities, `walls=off` keeps both
 *   (and blockAt and the observation) to what is in sight.
 * - `vanilla`: what a player perceives. Blocks and entities only when in sight from the eyes, within
 *   the view distance (and the fog's), on the blocks' real shapes; besides that hearing, the debug
 *   screen's lines (F3), and the pie chart's block entities. The benchmark's profile (z1 asks for it;
 *   the eval's default stays open for now).
 */
export type PerceptionMode = "open" | "vanilla";

export interface Perception {
  mode: PerceptionMode;
  /** open: the farthest findBlocks and nearbyEntities look; unset, as before (findBlocks 128). */
  radius?: number;
  /** open: false keeps findBlocks, nearbyEntities, blockAt and the observation to what is in sight. Default true. */
  throughWalls?: boolean;
  /** vanilla: hearing in the observation. Default true. */
  hearing?: boolean;
  /** vanilla: the brain's `look` tool, images of the bot's own view (rate-limited, each counted as a model call). Default off (5g's cost test). */
  images?: boolean;
}

export const OPEN: Perception = { mode: "open" };
export const VANILLA: Perception = { mode: "vanilla" };

/** A scenario's or a setting's form: a mode name, a spec ("open:radius=48,walls=off"), or the object. */
export type PerceptionSetting = PerceptionMode | string | Perception;

const onOff = (value: string, key: string): boolean => {
  if (/^(on|true|yes|1)$/i.test(value)) return true;
  if (/^(off|false|no|0)$/i.test(value)) return false;
  throw new Error(`perception: ${key} wants on or off, got "${value}"`);
};

/** "vanilla", "open", "open:radius=48,walls=off", "vanilla:hearing=off". */
export function parsePerception(setting: PerceptionSetting): Perception {
  if (typeof setting === "object") return { ...setting };
  const [modeText, rest] = setting.trim().split(":", 2);
  const mode = modeText.trim().toLowerCase();
  if (mode !== "open" && mode !== "vanilla") throw new Error(`perception: "${setting}" is neither open nor vanilla`);
  const out: Perception = { mode };
  for (const part of (rest ?? "").split(",").map((p) => p.trim()).filter(Boolean)) {
    const [key, value = ""] = part.split("=", 2).map((p) => p.trim());
    if (key === "radius" && mode === "open") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 1) throw new Error(`perception: radius wants a number of blocks, got "${value}"`);
      out.radius = n;
    } else if (key === "walls" && mode === "open") out.throughWalls = onOff(value, key);
    else if (key === "hearing" && mode === "vanilla") out.hearing = onOff(value, key);
    else if (key === "images" && mode === "vanilla") out.images = onOff(value, key);
    else throw new Error(`perception: "${key}" is no setting of ${mode}`);
  }
  return out;
}

export function describePerception(p: Perception): string {
  const parts: string[] = [];
  if (p.radius !== undefined) parts.push(`radius=${p.radius}`);
  if (p.throughWalls === false) parts.push("walls=off");
  if (p.hearing === false) parts.push("hearing=off");
  if (p.images === true) parts.push("images=on");
  return parts.length > 0 ? `${p.mode}:${parts.join(",")}` : p.mode;
}

/** The environment variable that sets the profile for the eval and the agent. */
export const PERCEPTION_ENV = "MC_PERCEPTION";

/**
 * Which setting wins: a command-line flag, then the environment variable, then the scenario's own,
 * then the default (open, for the eval and the agent). The flag and the variable are the
 * operator's choice for this run; a scenario says what it was written for.
 */
export function resolvePerception(sources: { flag?: string | null; env?: NodeJS.ProcessEnv; scenario?: PerceptionSetting; fallback: PerceptionSetting }): { perception: Perception; from: "flag" | "env" | "scenario" | "default" } {
  const fromEnv = sources.env?.[PERCEPTION_ENV]?.trim();
  if (sources.flag) return { perception: parsePerception(sources.flag), from: "flag" };
  if (fromEnv) return { perception: parsePerception(fromEnv), from: "env" };
  if (sources.scenario !== undefined) return { perception: parsePerception(sources.scenario), from: "scenario" };
  return { perception: parsePerception(sources.fallback), from: "default" };
}

const profiles = new WeakMap<Bot, Perception>();

export function setPerception(bot: Bot, perception: Perception): void {
  profiles.set(bot, { ...perception });
  // From now on, so a chest set down later is in the pie chart.
  if (perception.mode === "vanilla") placedSince(bot);
}

/** The bot's profile; open when none was set. */
export function perceptionOf(bot: Bot): Perception {
  return profiles.get(bot) ?? OPEN;
}

/** Only what is in sight: the vanilla profile, or open with walls off. */
export function inSightOnly(p: Perception): boolean {
  return p.mode === "vanilla" || p.throughWalls === false;
}

/** How far the profile looks at most: vanilla the eyes' view distance, open its radius (or none). */
function reachOf(bot: Bot, p: Perception): number {
  if (p.mode === "vanilla") return viewDistance(bot);
  return p.radius ?? Infinity;
}

/** Candidates a findBlocks in sight looks at, nearest first (most hidden ones cost a few lookups each). */
const SIGHT_CANDIDATES = 4000;

/** `mc.findBlocks` under the bot's profile. Open with its defaults is the same call as before 5g. */
export function perceivedFindBlocks(bot: Bot, pattern: unknown, options: { maxDistance?: number; count?: number } = {}): BlockInfo[] {
  // 6t: labelled for the lag watcher (lag.ts): a search of 128 in a program's loop was one of the long holds.
  return working(`mc.findBlocks(${typeof pattern === "string" ? JSON.stringify(pattern) : "..."}, ${options.maxDistance ?? 32})`, () => perceivedFindBlocksNow(bot, pattern, options));
}

function perceivedFindBlocksNow(bot: Bot, pattern: unknown, options: { maxDistance?: number; count?: number }): BlockInfo[] {
  const p = perceptionOf(bot);
  if (!inSightOnly(p)) return p.radius === undefined ? findBlocks(bot, pattern, options) : findBlocks(bot, pattern, { ...options, maxDistance: Math.min(options.maxDistance ?? 32, p.radius) });
  const ids = requireBlockIds(bot.registry, pattern);
  const reach = Math.min(Math.min(Math.max(1, options.maxDistance ?? 32), 128), reachOf(bot, p));
  const count = Math.min(Math.max(1, options.count ?? 10), 200);
  const eye = eyePosition(bot);
  const origin = bot.entity.position;
  const candidates = bot.findBlocks({ matching: ids, maxDistance: reach, count: SIGHT_CANDIDATES }).sort((a, b) => a.distanceSquared(origin) - b.distanceSquared(origin));
  const out: BlockInfo[] = [];
  const taken = new Set<string>();
  for (const cell of candidates) {
    if (out.length >= count) break;
    // 12j: the eyes' sight, through iron bars (sight.ts EYES_SEE_THROUGH), here and in the lists below.
    if (!blockInSight(bot, cell, eye, reach, false, true)) continue;
    const block = bot.blockAt(cell);
    taken.add(`${cell.x},${cell.y},${cell.z}`);
    out.push({ name: block?.name ?? "unknown", position: { x: cell.x, y: cell.y, z: cell.z }, distance: Math.round(origin.distanceTo(cell.offset(0.5, 0.5, 0.5)) * 10) / 10 });
  }
  // The nearest candidates of a common kind (stone) can all be buried ones close by: a cliff further
  // off was never looked at (5g's vanilla t3 "saw no stone at first"). Then a look round adds what the
  // eyes see far off.
  if (out.length < count) {
    const wanted = new Set(ids);
    const states = bot.registry.blocksByStateId;
    const far: BlockInfo[] = [];
    for (const [key, cell] of farLook(bot, ids, wanted, reach)) {
      if (taken.has(key)) continue;
      const block = states[cell.stateId];
      if (!block || !wanted.has(block.id)) continue;
      const distance = Math.round(origin.distanceTo(new Vec3(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5)) * 10) / 10;
      if (distance > reach) continue;
      far.push({ name: block.name, position: { x: cell.x, y: cell.y, z: cell.z }, distance });
    }
    out.push(...far.sort((a, b) => a.distance - b.distance).slice(0, count - out.length));
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/**
 * The far look of a vanilla findBlocks (7g): the look round's cells that may be of the kind. The whole look round of
 * `visibleSurface` when it holds one for these eyes now (the same cells as before 7g); else a look round for the kind
 * alone (sight.ts `visibleSurfaceOf`), the same cells of it, with no ray walked where no section near may hold the
 * kind. Before, the whole look round was made at every new eye cell: 80 to 175 ms in the sea under z1n-s8's ice,
 * where its 20,000 rays pass every water cell, for a plan step's blockNear end_portal_frame every half second.
 */
function farLook(bot: Bot, ids: number[], wanted: Set<number>, reach: number): Map<string, SeenCell> {
  const whole = cachedVisibleSurface(bot, reach);
  if (whole) return whole;
  const states = bot.registry.blocksByStateId;
  const known = new Map<number, boolean>();
  const isWanted = (stateId: number): boolean => {
    let yes = known.get(stateId);
    if (yes === undefined) {
      const block = states[stateId];
      yes = !!block && wanted.has(block.id);
      known.set(stateId, yes);
    }
    return yes;
  };
  return visibleSurfaceOf(bot, reach, { key: ids.join(","), wanted: isWanted, sections: (eye, radius) => sectionsThatMayHold(bot, isWanted, eye, radius) });
}

/** The cells a player knows without looking: where its feet and head are, and what it stands on. */
function ownCell(bot: Bot, cell: Vec3Like): boolean {
  const feet = bot.entity.position.floored();
  return cell.x === feet.x && cell.z === feet.z && cell.y >= feet.y - 1 && cell.y <= feet.y + 1;
}

/** `mc.blockAt` under the profile: in sight only, a block out of sight comes back as "unseen". */
export function perceivedBlockAt(bot: Bot, pos: Vec3Like): BlockAtResult | null {
  const result = blockAt(bot, pos);
  const p = perceptionOf(bot);
  if (!result || !inSightOnly(p)) return result;
  const cell = result.position;
  if (ownCell(bot, cell) || blockInSight(bot, cell, eyePosition(bot), reachOf(bot, p), false, true)) return result;
  return { name: "unseen", position: cell, solid: false, unseen: true };
}

/**
 * The world as the brain's plan checks see it (5p): its steps' and milestones' `doneWhen`
 * (core/conditions evaluate). In a profile that sees only what is in sight (vanilla, open with
 * walls off) the two kinds that read the world beyond the bot itself use what the bot perceives:
 * `blockAt` the block at a position only when the eyes see it ("unseen" otherwise, as mc.blockAt),
 * `blockNear` the nearest block of a kind among those in sight, the same search as mc.findBlocks.
 * The rest is the bot's own state (position, dimension, health, food, inventory) or its memory (a
 * chest's contents, added by the brain). Before, both read the loaded world through walls in every
 * profile, and the result told the model the block's position (5p: "check holds: nether_bricks at
 * ..., 63.2 away" with the bricks behind the rock). The open profile: snapshotFromBot unchanged. The
 * harness's own success check keeps snapshotFromBot (the scenario's facts, through walls).
 */
export function perceivedSnapshot(bot: Bot): WorldState {
  const state = snapshotFromBot(bot);
  if (!inSightOnly(perceptionOf(bot))) return state;
  return {
    ...state,
    blockAt: (pos) => {
      const seen = perceivedBlockAt(bot, { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) });
      return seen ? seen.name : null;
    },
    nearestBlock: (pattern, maxDistance) => {
      let found: BlockInfo[];
      try {
        found = perceivedFindBlocks(bot, pattern, { maxDistance: Math.min(Math.max(1, maxDistance), MAX_BLOCK_SEARCH), count: 1 });
      } catch {
        return null;
      }
      const best = found.reduce<BlockInfo | null>((a, b) => (!a || b.distance < a.distance ? b : a), null);
      if (!best || best.distance > maxDistance) return null;
      return { name: best.name, position: best.position, distance: best.distance };
    }
  };
}

/** `mc.nearbyEntities` under the profile. Other players' name tags show through walls within 64 blocks. */
export function perceivedNearbyEntities(bot: Bot, options: { maxDistance?: number; name?: string; kind?: EntityKind } = {}): EntityInfo[] {
  const p = perceptionOf(bot);
  const limited = p.radius !== undefined ? { ...options, maxDistance: Math.min(options.maxDistance ?? 32, p.radius) } : options;
  const all = nearbyEntities(bot, limited);
  if (!inSightOnly(p)) return markSight(bot, all);
  const eye = eyePosition(bot);
  const reach = reachOf(bot, p);
  return all.filter((info) => {
    const entity = bot.entities[info.id];
    if (!entity) return false;
    if (info.kind === "player" && info.distance <= 64) return true;
    // 12j: a crystal in its cage too (the owner: "you see crystals through bars").
    return entityInSight(bot, entity, eye, reach, true);
  });
}

/** The observation's block summary, of the blocks in sight within the same box (16 around, 8 up and down). */
function blocksInSight(bot: Bot, reach: number): Observation["blocks"] {
  const origin = bot.entity.position.floored();
  const eye = eyePosition(bot);
  const byName = new Map<string, { count: number; nearest: Vec3Like; distSq: number }>();
  const lava: Vec3Like[] = [];
  for (let dy = -SCAN_VERTICAL; dy <= SCAN_VERTICAL; dy++) {
    for (let dx = -SCAN_HORIZONTAL; dx <= SCAN_HORIZONTAL; dx++) {
      for (let dz = -SCAN_HORIZONTAL; dz <= SCAN_HORIZONTAL; dz++) {
        const x = origin.x + dx;
        const y = origin.y + dy;
        const z = origin.z + dz;
        const info = cellInfo(bot, x, y, z);
        if (!info || AIR.has(info.name)) continue;
        const cell = { x, y, z };
        if (!ownCell(bot, cell) && !blockInSight(bot, cell, eye, reach, false, true)) continue;
        if (info.name === "lava") lava.push(cell);
        const distSq = dx * dx + dy * dy + dz * dz;
        const entry = byName.get(info.name);
        if (!entry) byName.set(info.name, { count: 1, nearest: cell, distSq });
        else {
          entry.count += 1;
          if (distSq < entry.distSq) {
            entry.distSq = distSq;
            entry.nearest = cell;
          }
        }
      }
    }
  }
  // 10w: the lava in sight, a lake (still) or a fall (flowing) (lavaKind.ts).
  const note = lava.length > 0 ? lavaNote(bot, lava) : "";
  return [...byName.entries()]
    .map(([name, e]) => ({ name, count: e.count, nearest: e.nearest, distance: Math.round(Math.sqrt(e.distSq) * 10) / 10, ...(name === "lava" && note ? { note } : {}) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_BLOCK_TYPES);
}

/** The game's yaw (0 south, 90 west, 180 north, -90 east) and pitch (90 down) from mineflayer's. */
function gameAngles(bot: Bot): { yaw: number; pitch: number } {
  let yaw = 180 - (bot.entity.yaw * 180) / Math.PI;
  yaw = ((((yaw + 180) % 360) + 360) % 360) - 180;
  return { yaw: Math.round(yaw * 10) / 10, pitch: Math.round((-bot.entity.pitch * 180) / Math.PI * 10) / 10 };
}

export function f3Info(bot: Bot): F3Info {
  const feet = bot.entity.position.floored();
  const ahead = bot.entity.position.offset(-Math.sin(bot.entity.yaw) * 10, 0, -Math.cos(bot.entity.yaw) * 10);
  const world = bot.world as unknown as { getSkyLight?: (p: Vec3) => number; getBlockLight?: (p: Vec3) => number };
  const eye = eyePosition(bot);
  const reach = viewDistance(bot);
  const others = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position);
  return {
    facing: { direction: compassDirection(bot.entity.position, ahead), ...gameAngles(bot) },
    // biome1: the client's own data (biome.ts); a block's `biome` is always empty on 1.21.11.
    biome: biomeAt(bot, feet) || "unknown",
    light: { sky: world.getSkyLight?.(feet) ?? 0, block: world.getBlockLight?.(feet) ?? 0 },
    entities: { inSight: others.filter((e) => entityInSight(bot, e, eye, reach, true)).length, loaded: others.length }
  };
}

/** The observation under the bot's profile. Open with its defaults is the same snapshot as before 5g. */
/**
 * Open profile: which hostile mobs the eyes see (5j: in 5i's n3 runs the model shot again and again
 * at blazes it listed through the rock, "no clear shot" 30 times in one run). Others unchanged. 12j: an arrow's line,
 * so iron bars stay solid here (an arrow does not pass them).
 */
function markSight(bot: Bot, infos: EntityInfo[]): EntityInfo[] {
  const eye = eyePosition(bot);
  return infos.map((info) => {
    if (info.kind !== "hostile") return info;
    const entity = bot.entities[info.id];
    return entity ? { ...info, inSight: entityInSight(bot, entity, eye) } : info;
  });
}

export function observeAs(bot: Bot): Observation {
  const p = perceptionOf(bot);
  if (p.mode === "open" && p.throughWalls !== false && p.radius === undefined) {
    const o = observe(bot);
    o.entities = markSight(bot, o.entities);
    return o;
  }
  if (!inSightOnly(p)) return observe(bot, { entities: () => perceivedNearbyEntities(bot) });
  const reach = reachOf(bot, p);
  const o = observe(bot, { blocks: () => blocksInSight(bot, Math.min(reach, 32)), entities: () => perceivedNearbyEntities(bot) });
  o.perception = { mode: p.mode, inSightOnly: true, ...(p.mode === "vanilla" ? { viewDistance: Math.round(viewDistance(bot)) } : {}) };
  if (p.mode === "vanilla") {
    if (p.hearing !== false) o.heard = heardSounds(bot);
    o.f3 = f3Info(bot);
    o.pieChart = pieChart(bot);
  }
  return o;
}

/**
 * Block entities the game draws, by name: what the debug screen's pie chart counts (chests,
 * spawners, beds, signs, banners, heads, the end portal and gateway, beacons, ...); not furnaces
 * or hoppers, which it draws as plain blocks.
 */
const DRAWN_BLOCK_ENTITIES = /^(chest|trapped_chest|ender_chest|spawner|trial_spawner|vault|enchanting_table|lectern|bell|conduit|beacon|end_portal|end_gateway|campfire|soul_campfire|decorated_pot|suspicious_sand|suspicious_gravel|.*_shulker_box|shulker_box|.*_bed|.*_sign|.*_hanging_sign|.*_wall_sign|.*_wall_hanging_sign|.*_banner|.*_wall_banner|.*_head|.*_wall_head|.*_skull|.*_wall_skull)$/;
/** How far the game draws them: 64 blocks, the end portal, its gateway and a beacon 256. */
const DRAWN_FAR = new Set(["end_portal", "end_gateway", "beacon"]);

export interface PieChart {
  /** Block entities drawn in each compass sector (45 degrees, any height), through walls: what turning round with the pie chart open shows. */
  sectors: Record<string, number>;
  total: number;
  /** How far chests, spawners and the like are drawn: 64 blocks. */
  range: number;
  /** How far end portals, end gateways and beacons are drawn: up to 256, at most the view distance. */
  farRange: number;
}

/**
 * The pie chart (allowed in Java any% RSG, rules v8, a run then marked F3): the share of the frame
 * spent drawing block entities. Turned round with it open, a player learns in which directions
 * chests, spawners or an end portal are drawn, through walls, but not what or how far.
 */
/** Drawn block entities placed after their chunk arrived (a chest set down): the client makes those itself, they come in no chunk's list. */
const placedDrawn = new WeakMap<Bot, Set<string>>();

function placedSince(bot: Bot): Set<string> {
  let placed = placedDrawn.get(bot);
  if (!placed) {
    const set = new Set<string>();
    placed = set;
    placedDrawn.set(bot, set);
    bot.on("blockUpdate", (_old: unknown, block: { name?: string; position?: Vec3 } | null) => {
      if (!block?.position) return;
      const key = `${block.position.x},${block.position.y},${block.position.z}`;
      if (block.name && DRAWN_BLOCK_ENTITIES.test(block.name)) set.add(key);
      else set.delete(key);
    });
  }
  return placed;
}

export function pieChart(bot: Bot): PieChart {
  const origin = bot.entity.position;
  const placed = placedSince(bot);
  const render = Math.min((bot.game as unknown as { serverViewDistance?: number })?.serverViewDistance ?? 10, 12) * 16;
  const sectors: Record<string, number> = { north: 0, "north-east": 0, east: 0, "south-east": 0, south: 0, "south-west": 0, west: 0, "north-west": 0 };
  let total = 0;
  // The block entities the client got with its chunks (a few per chunk at most), each checked against
  // the block that stands there now. A search of the blocks by name would look at every section's
  // palette within 64 blocks for 400 kinds: a second of the event loop per observation (measured, 5g).
  const columns = (bot.world as unknown as { getColumns?: () => Array<{ chunkX: string | number; chunkZ: string | number; column: { blockEntities?: Record<string, unknown> } }> }).getColumns?.() ?? [];
  const at = new Vec3(0, 0, 0);
  const cells: Array<[number, number, number]> = [];
  for (const { chunkX, chunkZ, column } of columns) {
    const baseX = Number(chunkX) * 16;
    const baseZ = Number(chunkZ) * 16;
    if (Math.abs(baseX + 8 - origin.x) > render + 16 || Math.abs(baseZ + 8 - origin.z) > render + 16) continue;
    for (const key of Object.keys(column.blockEntities ?? {})) {
      const [x, y, z] = key.split(",").map(Number);
      cells.push([baseX + x, y, baseZ + z]);
    }
  }
  const seen = new Set<string>();
  for (const key of placed) cells.push(key.split(",").map(Number) as [number, number, number]);
  for (const [x, y, z] of cells) {
    const key = `${x},${y},${z}`;
    if (seen.has(key)) continue;
    seen.add(key);
    at.set(x, y, z);
    const id = bot.world.getBlockStateId(at);
    const name = id === undefined || id === null ? undefined : bot.registry.blocksByStateId[id]?.name;
    if (!name || !DRAWN_BLOCK_ENTITIES.test(name)) continue;
    const distance = origin.distanceTo(at.offset(0.5, 0.5, 0.5));
    if (distance > (DRAWN_FAR.has(name) ? Math.min(256, render) : 64)) continue;
    const direction = compassDirection(origin, at.offset(0.5, 0.5, 0.5));
    if (direction === "here") continue;
    sectors[direction] += 1;
    total += 1;
  }
  return { sectors, total, range: 64, farRange: Math.min(256, render) };
}

/** For an action that picks the nearest of a kind itself: the nearest one in sight, or why there is none. */
export function nearestEntityInSight(bot: Bot, name: string, maxDistance?: number): EntityInfo {
  const found = perceivedNearbyEntities(bot, { name, ...(maxDistance !== undefined ? { maxDistance } : {}) })[0];
  if (!found) throw new ActionError("not_found", `no ${name} in sight${maxDistance !== undefined ? ` within ${maxDistance} blocks` : ""}`);
  return found;
}

/** The nearest block of a kind in sight, or why there is none. */
export function nearestBlockInSight(bot: Bot, pattern: string, maxDistance: number): Vec3Like {
  const found = perceivedFindBlocks(bot, pattern, { maxDistance, count: 1 })[0];
  if (!found) throw new ActionError("not_found", `no ${pattern} in sight within ${maxDistance} blocks`);
  return found.position;
}

/** A position check for actions that search themselves (collect): whether the cell is in sight now. */
export function seenNow(bot: Bot): (cell: Vec3Like) => boolean {
  const p = perceptionOf(bot);
  if (!inSightOnly(p)) return () => true;
  const reach = reachOf(bot, p);
  return (cell) => blockInSight(bot, cell, eyePosition(bot), reach);
}
