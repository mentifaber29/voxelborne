import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { normalizeDimension } from "../core/worldState";
import type { SectionGrid } from "./findBlocks";

/**
 * What a player's eyes reach (phase 5g): a line from the eyes to a point is open when no block on
 * the way hides it, met on the blocks' real shapes (a fence, a slab, bars let sight through their
 * gaps). The vanilla perception profile lets the agent see blocks and entities only so.
 */

/** Blocks a player sees through although they have a full shape: glass, ice, barriers, a spawner's cage, slime and honey, a beacon. */
const SEE_THROUGH = new Set(["glass", "ice", "frosted_ice", "barrier", "spawner", "trial_spawner", "vault", "slime_block", "honey_block", "beacon", "light"]);
const SEE_THROUGH_PATTERN = /(^|_)glass(_pane)?$/;

/**
 * 12j, the owner (2026-11-27): "you see crystals through bars". Blocks the eyes see through although their shape stops
 * an arrow (the server's collider clip), a hand's pick and an enderman's stare (its line of sight is the collider's):
 * iron bars, whose texture is mostly gaps. Their shape stays solid for every line but the eyes': `eyes` below (the
 * perception's lists, the End's crystal book) and the look round (only ever what the eyes see). Archery, the gaze guard
 * and the hands keep their own raycasts against the shapes.
 */
export const EYES_SEE_THROUGH: ReadonlySet<string> = new Set(["iron_bars"]);

export function seeThroughName(name: string): boolean {
  if (name === "tinted_glass") return false;
  return SEE_THROUGH.has(name) || SEE_THROUGH_PATTERN.test(name);
}

interface StateInfo {
  name: string;
  /** Hides everything behind it: a full cube that is not see-through, or lava. */
  full: boolean;
  /** The parts that hide what is behind them, relative to the cell; null when sight passes. */
  boxes: number[][] | null;
}

type BlockClass = { fromStateId(stateId: number, biomeId: number): { name: string; shapes?: number[][] } };
const caches = new WeakMap<object, { Block: BlockClass; states: Map<number, StateInfo> }>();

function cacheFor(bot: Bot): { Block: BlockClass; states: Map<number, StateInfo> } {
  const key = bot.registry as unknown as object;
  let cache = caches.get(key);
  if (!cache) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Block = require("prismarine-block")(bot.registry) as BlockClass;
    cache = { Block, states: new Map() };
    caches.set(key, cache);
  }
  return cache;
}

function stateInfo(bot: Bot, stateId: number): StateInfo {
  const cache = cacheFor(bot);
  let info = cache.states.get(stateId);
  if (!info) {
    const block = cache.Block.fromStateId(stateId, 0);
    const name = block.name;
    const shapes = block.shapes ?? [];
    if (name === "lava") info = { name, full: true, boxes: null };
    else if (seeThroughName(name) || shapes.length === 0) info = { name, full: false, boxes: null };
    else {
      const full = shapes.length === 1 && shapes[0][0] <= 0 && shapes[0][1] <= 0 && shapes[0][2] <= 0 && shapes[0][3] >= 1 && shapes[0][4] >= 1 && shapes[0][5] >= 1;
      info = { name, full, boxes: full ? null : shapes };
    }
    cache.states.set(stateId, info);
  }
  return info;
}

const cursor = new Vec3(0, 0, 0);

/** The cell's sight data, or null where the client has no chunk (nothing is seen there). */
export function cellInfo(bot: Bot, x: number, y: number, z: number): StateInfo | null {
  cursor.set(x, y, z);
  const id = bot.world.getBlockStateId(cursor);
  if (id === undefined || id === null) return null;
  return stateInfo(bot, id);
}

/** Whether the segment from a to b passes through the box (cell coordinates plus the box's own). */
function segmentHitsBox(a: Vec3Like, b: Vec3Like, x: number, y: number, z: number, box: number[]): boolean {
  let t0 = 0;
  let t1 = 1;
  const from = [a.x, a.y, a.z];
  const delta = [b.x - a.x, b.y - a.y, b.z - a.z];
  const base = [x, y, z];
  for (let i = 0; i < 3; i++) {
    const lo = base[i] + box[i];
    const hi = base[i] + box[i + 3];
    if (Math.abs(delta[i]) < 1e-12) {
      if (from[i] < lo || from[i] > hi) return false;
    } else {
      let tEnter = (lo - from[i]) / delta[i];
      let tExit = (hi - from[i]) / delta[i];
      if (tEnter > tExit) [tEnter, tExit] = [tExit, tEnter];
      t0 = Math.max(t0, tEnter);
      t1 = Math.min(t1, tExit);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * True when nothing hides `to` from `from`. With `target` (a cell), reaching that cell counts as
 * seeing it, whatever its own shape. Cells the client has not loaded hide everything. With
 * `throughFluids` lava hides nothing either: the crosshair's pick of a block (its outline, F3's
 * "Targeted Block") passes through fluids, which only the eyes cannot (9n). With `eyes` (12j) the eyes' line: iron bars
 * hide nothing (EYES_SEE_THROUGH); without it their shape stops the line, as an arrow's or a stare's.
 */
export function lineOfSight(bot: Bot, from: Vec3Like, to: Vec3Like, target?: Vec3Like, throughFluids = false, eyes = false): boolean {
  let x = Math.floor(from.x);
  let y = Math.floor(from.y);
  let z = Math.floor(from.z);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? 1 / Math.abs(dx) : Infinity;
  const tDeltaY = dy !== 0 ? 1 / Math.abs(dy) : Infinity;
  const tDeltaZ = dz !== 0 ? 1 / Math.abs(dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - from.x : from.x - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - from.y : from.y - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - from.z : from.z - z) * tDeltaZ : Infinity;
  for (let i = 0; i < 4096; i++) {
    if (target && x === target.x && y === target.y && z === target.z) return true;
    const info = cellInfo(bot, x, y, z);
    if (!info) return false;
    if (info.full && !(throughFluids && info.name === "lava")) return false;
    if (info.boxes && !(eyes && EYES_SEE_THROUGH.has(info.name)) && info.boxes.some((box) => segmentHitsBox(from, to, x, y, z, box))) return false;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      if (tMaxX > 1) break;
      x += stepX;
      tMaxX += tDeltaX;
    } else if (tMaxY < tMaxZ) {
      if (tMaxY > 1) break;
      y += stepY;
      tMaxY += tDeltaY;
    } else {
      if (tMaxZ > 1) break;
      z += stepZ;
      tMaxZ += tDeltaZ;
    }
  }
  return !target;
}

export function eyePosition(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, (bot.entity as Entity & { eyeHeight?: number }).eyeHeight ?? 1.62, 0);
}

/**
 * How far a player sees here, in blocks: the chunks the server sends (its view distance, at most
 * the client's), less in fog. The Nether's fog ends at half the render distance (at most 96), under
 * water a player sees about 32 blocks, in lava about one.
 */
export function viewDistance(bot: Bot): number {
  const render = renderDistance(bot);
  const eyes = eyePosition(bot).floored();
  const at = cellInfo(bot, eyes.x, eyes.y, eyes.z)?.name;
  if (at === "lava") return 1;
  if (at === "water" || at === "bubble_column") return Math.min(render, 32);
  if (normalizeDimension(bot.game?.dimension) === "the_nether") return Math.min(render, 192) * 0.5;
  return render;
}

/** 12j: the chunks' reach round the bot, in blocks (the server's view distance, at most the client's): no fog, no water. */
export function renderDistance(bot: Bot): number {
  const server = (bot.game as unknown as { serverViewDistance?: number })?.serverViewDistance ?? 10;
  const setting = bot.settings?.viewDistance;
  const client = typeof setting === "number" ? setting : setting === "tiny" ? 2 : setting === "short" ? 4 : setting === "normal" ? 8 : 12;
  return Math.min(server, client) * 16;
}

/** Each face's normal and two directions along it. */
const FACES: Array<{ n: [number, number, number]; u: [number, number, number]; v: [number, number, number] }> = [
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0] }
];
/** Points on a face (in its two tangent directions), the middle first. */
const ON_FACE: Array<[number, number]> = [
  [0, 0],
  [0.3, 0.3],
  [-0.3, 0.3],
  [0.3, -0.3],
  [-0.3, -0.3]
];

/**
 * Whether the eyes see some part of the block in this cell: one of its faces turned toward them,
 * not covered by a full neighbour, with an open line to a point on it. With `throughFluids`, whether
 * the crosshair can be put on it (lava neither covers a face nor stops the line: lineOfSight's). With
 * `eyes` (12j), the eyes' sight: through iron bars.
 */
export function blockInSight(bot: Bot, cell: Vec3Like, eye: Vec3 = eyePosition(bot), maxDistance: number = viewDistance(bot), throughFluids = false, eyes = false): boolean {
  const cx = cell.x + 0.5;
  const cy = cell.y + 0.5;
  const cz = cell.z + 0.5;
  if (Math.hypot(eye.x - cx, eye.y - cy, eye.z - cz) > maxDistance + 0.87) return false;
  if (Math.floor(eye.x) === cell.x && Math.floor(eye.y) === cell.y && Math.floor(eye.z) === cell.z) return true;
  for (const { n, u: [ux, uy, uz], v: [vx, vy, vz] } of FACES) {
    const [nx, ny, nz] = n;
    const fx = cx + nx * 0.5;
    const fy = cy + ny * 0.5;
    const fz = cz + nz * 0.5;
    if ((eye.x - fx) * nx + (eye.y - fy) * ny + (eye.z - fz) * nz <= 0) continue;
    const neighbour = cellInfo(bot, cell.x + nx, cell.y + ny, cell.z + nz);
    if (!neighbour || (neighbour.full && !(throughFluids && neighbour.name === "lava"))) continue;
    for (const [a, b] of ON_FACE) {
      // A hair inside the cell, so the line ends in it.
      const point = { x: fx + a * ux + b * vx - nx * 0.01, y: fy + a * uy + b * vy - ny * 0.01, z: fz + a * uz + b * vz - nz * 0.01 };
      if (lineOfSight(bot, eye, point, cell, throughFluids, eyes)) return true;
    }
  }
  return false;
}

/**
 * How far away the game draws an entity (the client's rule: 64 times the mean edge of its box, at
 * the default entity distance): a zombie about 67 blocks, a dropped item 16, a ghast 256.
 */
export function entityRenderDistance(entity: Entity): number {
  const w = entity.width ?? 0.6;
  const h = entity.height ?? 1.8;
  const size = (w + h + w) / 3;
  return 64 * (Number.isFinite(size) && size > 0 ? size : 1);
}

/** Whether the eyes see some of the entity: its middle, the top or the bottom of its box. With `eyes` (12j), through iron bars. */
export function entityInSight(bot: Bot, entity: Entity, eye: Vec3 = eyePosition(bot), maxDistance: number = viewDistance(bot), eyes = false): boolean {
  if (!entity.position) return false;
  return pointsInSight(bot, entity.position, entity.height ?? 1.8, eye, Math.min(maxDistance, entityRenderDistance(entity)), eyes);
}

/** 12j: entityInSight's three points (the middle, the top, the bottom) of a body `height` tall standing at `at`, within `maxDistance`. */
export function pointsInSight(bot: Bot, at: Vec3, height: number, eye: Vec3, maxDistance: number, eyes = false): boolean {
  if (eye.distanceTo(at) > maxDistance) return false;
  for (const dy of [height / 2, Math.max(0.05, height - 0.1), 0.1]) {
    if (lineOfSight(bot, eye, at.offset(0, dy, 0), undefined, false, eyes)) return true;
  }
  return false;
}

// ---- 11v: what is in front (the owner, 2026-11-27: "only endermen in its field of view in front, not ones behind it") ----

/**
 * The frustum of a player's default view: the game's default FOV of 70 is the vertical angle (35 up and down round the
 * look), and on a 16:9 screen the horizontal half-angle is atan(tan 35 × 16/9) = 51.2. The sprint's wider FOV and the
 * view bobbing are left out (a little narrower than a sprinting player's view, never wider).
 */
export const VIEW_FOV_DEG = 70;
export const VIEW_ASPECT = 16 / 9;
const TAN_HALF_V = Math.tan(((VIEW_FOV_DEG / 2) * Math.PI) / 180);
const TAN_HALF_H = TAN_HALF_V * VIEW_ASPECT;
/** The half-angles, in degrees: 35 up and down, 51.2 to either side. */
export const VIEW_HALF_V_DEG = VIEW_FOV_DEG / 2;
export const VIEW_HALF_H_DEG = (Math.atan(TAN_HALF_H) * 180) / Math.PI;
/** The game's near plane (0.05): nothing nearer than that in front is drawn. */
const NEAR_PLANE = 0.05;

/** A look as mineflayer has it: radians, yaw 0 north (-z) and growing to the west, pitch positive up. */
export interface LookAngles {
  yaw: number;
  pitch: number;
}

/** The body's look (bot.entity's yaw and pitch: what the physics walks by and the sent looks start from). */
export function bodyLook(bot: Bot): LookAngles {
  return { yaw: bot.entity?.yaw ?? 0, pitch: bot.entity?.pitch ?? 0 };
}

/**
 * Whether a point is inside the view's frustum from `eye` along `look`: in front of the near plane, within the screen's
 * width (51.2 either side) and height (35 up and down) as the camera projects it. Pure.
 */
export function inFrustum(eye: Vec3Like, look: LookAngles, point: Vec3Like): boolean {
  const cy = Math.cos(look.yaw);
  const sy = Math.sin(look.yaw);
  const cp = Math.cos(look.pitch);
  const sp = Math.sin(look.pitch);
  // The camera's forward, right and up (up = right × forward).
  const fx = -sy * cp;
  const fy = sp;
  const fz = -cy * cp;
  const rx = cy;
  const rz = -sy;
  const ux = -rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy;
  const dx = point.x - eye.x;
  const dy = point.y - eye.y;
  const dz = point.z - eye.z;
  const depth = dx * fx + dy * fy + dz * fz;
  if (depth <= NEAR_PLANE) return false;
  const across = dx * rx + dz * rz;
  const up = dx * ux + dy * uy + dz * uz;
  return Math.abs(across) <= depth * TAN_HALF_H && Math.abs(up) <= depth * TAN_HALF_V;
}

/**
 * 11v: whether the eyes see some of the entity in front: a point of its body (the middle, the top or the bottom, as
 * entityInSight) inside the view's frustum with an open line to it. What a player has on its screen.
 */
export function entityInView(bot: Bot, entity: Entity, look: LookAngles = bodyLook(bot), eye: Vec3 = eyePosition(bot), maxDistance: number = viewDistance(bot)): boolean {
  if (!entity.position) return false;
  const distance = eye.distanceTo(entity.position);
  if (distance > Math.min(maxDistance, entityRenderDistance(entity))) return false;
  const h = entity.height ?? 1.8;
  for (const dy of [h / 2, Math.max(0.05, h - 0.1), 0.1]) {
    const p = entity.position.offset(0, dy, 0);
    if (inFrustum(eye, look, p) && lineOfSight(bot, eye, p)) return true;
  }
  return false;
}

export interface SeenCell {
  x: number;
  y: number;
  z: number;
  stateId: number;
}

const surfaces = new WeakMap<Bot, { key: string; at: number; cells: Map<string, SeenCell> }>();
/** A look round is kept this long while the eyes stay in the same cell. */
const SURFACE_TTL_MS = 3000;

/**
 * What the eyes see all round, far off too (5i, for vanilla findBlocks): rays from the eyes in every
 * direction (a Fibonacci sphere, about 1.4 degrees apart with 20,000), each to the first block that
 * hides what is behind it; the cells passed on the way that are not air (grass, flowers, glass) are
 * seen too. Coarse far off (a ray every 1.6 blocks at 64): it finds a cliff or a fortress wall, not
 * a single ore at 100 blocks. Kept for 3 s while the eyes stay in the same cell.
 */
export function visibleSurface(bot: Bot, reach: number, rays = 20000): Map<string, SeenCell> {
  const eye = eyePosition(bot);
  const key = surfaceKey(bot, eye, reach, rays);
  const cached = surfaces.get(bot);
  if (cached && cached.key === key && Date.now() - cached.at < SURFACE_TTL_MS) return cached.cells;
  const cells = lookRound(bot, eye, reach, rays, null);
  surfaces.set(bot, { key, at: Date.now(), cells });
  return cells;
}

function surfaceKey(bot: Bot, eye: Vec3, reach: number, rays: number): string {
  return `${Math.floor(eye.x)},${Math.floor(eye.y)},${Math.floor(eye.z)},${bot.game?.dimension},${Math.round(reach)},${rays}`;
}

/** 7g: the look round `visibleSurface` holds for these eyes, reach and rays, while it is kept; null when there is none. */
export function cachedVisibleSurface(bot: Bot, reach: number, rays = 20000): Map<string, SeenCell> | null {
  const cached = surfaces.get(bot);
  if (cached && cached.key === surfaceKey(bot, eyePosition(bot), reach, rays) && Date.now() - cached.at < SURFACE_TTL_MS) return cached.cells;
  return null;
}

/** 7g: what a look round is for: the states looked for, and which sections may hold one (findBlocks.ts `sectionsThatMayHold`). */
export interface SurfaceFilter {
  /** Names what is looked for, for the cache (the block ids, say). */
  key: string;
  /** Whether a cell's state is one looked for. */
  wanted(stateId: number): boolean;
  /** The sections within `radius` of the eyes that may hold one; null when not known (every section may). */
  sections(eye: Vec3, radius: number): SectionGrid | null;
}

const filteredSurfaces = new WeakMap<Bot, Map<string, { at: number; cells: Map<string, SeenCell> }>>();

/**
 * 7g: `visibleSurface`'s cells whose state the filter wants, in its order, kept as long: the same rays, each walked the
 * same way, but only the rays that come into a section that may hold a wanted state within the reach, and each only
 * as far as the last such section on it. The far look of a vanilla findBlocks wants only the blocks of its pattern:
 * the whole look round, 20,000 rays through the sea's water cells, took 80 to 175 ms at z1n-s8's place under the ice,
 * every half second for a plan step's blockNear end_portal_frame (no frame in any section near, nothing to look at).
 */
export function visibleSurfaceOf(bot: Bot, reach: number, filter: SurfaceFilter, rays = 20000): Map<string, SeenCell> {
  const eye = eyePosition(bot);
  const key = `${surfaceKey(bot, eye, reach, rays)}|${filter.key}`;
  let kept = filteredSurfaces.get(bot);
  if (!kept) {
    kept = new Map();
    filteredSurfaces.set(bot, kept);
  }
  const now = Date.now();
  const cached = kept.get(key);
  if (cached && now - cached.at < SURFACE_TTL_MS) return cached.cells;
  for (const [k, v] of kept) if (now - v.at >= SURFACE_TTL_MS) kept.delete(k);
  // The rays go as far as the reach (a block more for the section walk's rounding): the sections that far round.
  const grid = filter.sections(eye, reach + 2);
  const cells = grid && !grid.any ? new Map<string, SeenCell>() : lookRound(bot, eye, reach, rays, filter, grid);
  kept.set(key, { at: now, cells });
  return cells;
}

/**
 * The look round's rays (a Fibonacci sphere), each from the eyes to the first block that hides what is behind it or
 * to the reach; the cells passed that are not air recorded, the first time a ray comes to them. With a filter only
 * the wanted cells, and the rays skipped and cut short where no section may hold one.
 */
function lookRound(bot: Bot, eye: Vec3, reach: number, rays: number, filter: SurfaceFilter | null, grid: SectionGrid | null = null): Map<string, SeenCell> {
  const cells = new Map<string, SeenCell>();
  const golden = Math.PI * (3 - Math.sqrt(5));
  const read = stateReader(bot);
  const known = cacheFor(bot).states;
  // The cells met so far by number (a ray passes some 20 cells of water or glass, most met before by another ray):
  // a string key made only for a cell met the first time. The rays stay within the reach of the eye's cell.
  const seen = reach <= 2000 ? new Set<number>() : null;
  const ox = Math.floor(eye.x) - 2048;
  const oy = Math.floor(eye.y) - 2048;
  const oz = Math.floor(eye.z) - 2048;
  for (let i = 0; i < rays; i++) {
    const dy = 1 - (2 * (i + 0.5)) / rays;
    const r = Math.sqrt(1 - dy * dy);
    const theta = golden * i;
    const dx = Math.cos(theta) * r;
    const dz = Math.sin(theta) * r;
    // A ray is walked up to the reach; with a grid only when it comes into a section that may hold a wanted cell, and
    // a block past the last such (a margin of a block for the rounding of the two walks).
    let limit = reach;
    if (grid) {
      const last = lastSectionExit(eye, dx, dy, dz, reach + 1, grid);
      if (last < 0) continue;
      limit = Math.min(reach, last + 1);
    }
    let x = Math.floor(eye.x);
    let y = Math.floor(eye.y);
    let z = Math.floor(eye.z);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - eye.x : eye.x - x) * tDeltaX : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - eye.y : eye.y - y) * tDeltaY : Infinity;
    let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - eye.z : eye.z - z) * tDeltaZ : Infinity;
    let t = 0;
    while (t <= limit) {
      const id = read(x, y, z);
      if (id === undefined || id === null) break;
      const info = known.get(id) ?? stateInfo(bot, id);
      if (info.name !== "air" && info.name !== "cave_air" && info.name !== "void_air") {
        if (!filter || filter.wanted(id)) {
          if (seen) {
            const n = ((x - ox) * 4096 + (y - oy)) * 4096 + (z - oz);
            if (!seen.has(n)) {
              seen.add(n);
              cells.set(`${x},${y},${z}`, { x, y, z, stateId: id });
            }
          } else {
            const k = `${x},${y},${z}`;
            if (!cells.has(k)) cells.set(k, { x, y, z, stateId: id });
          }
        }
        // 12j: the look round is the eyes' alone: through iron bars.
        if (info.full || (info.boxes && !EYES_SEE_THROUGH.has(info.name))) break;
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
      }
    }
  }
  return cells;
}

type WorldSyncLike = {
  getBlockStateId(p: Vec3): number | null | undefined;
  getColumn(x: number, z: number): { getBlockStateId(p: Vec3): number } | null | undefined;
  getColumnAt?: unknown;
};
let worldSyncClass: { prototype: WorldSyncLike } | null | undefined;

/**
 * 7g: the world's answer to `getBlockStateId` for cells (whole numbers), for a walk of many cells in a few columns:
 * mineflayer's world (prismarine-world's WorldSync) finds a cell's column by a string key and makes two vectors for
 * every cell asked; here the column is kept while the cells stay in it, and asked as WorldSync asks it. Any other
 * world (a test's), or a WorldSync with its readers replaced, is asked cell by cell as before.
 */
function stateReader(bot: Bot): (x: number, y: number, z: number) => number | null | undefined {
  const world = bot.world as unknown as WorldSyncLike;
  const at = new Vec3(0, 0, 0);
  const each = (x: number, y: number, z: number): number | null | undefined => {
    at.set(x, y, z);
    return world.getBlockStateId(at);
  };
  if (worldSyncClass === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      worldSyncClass = require("prismarine-world/src/worldsync") as { prototype: WorldSyncLike };
    } catch {
      worldSyncClass = null;
    }
  }
  const proto = worldSyncClass?.prototype;
  if (!proto || !(world instanceof (worldSyncClass as unknown as new () => object)) || world.getBlockStateId !== proto.getBlockStateId || world.getColumn !== proto.getColumn || world.getColumnAt !== proto.getColumnAt) return each;
  const local = new Vec3(0, 0, 0);
  let cx = 0;
  let cz = 0;
  let column: ReturnType<WorldSyncLike["getColumn"]> = null;
  let first = true;
  return (x, y, z) => {
    const ncx = Math.floor(x / 16);
    const ncz = Math.floor(z / 16);
    if (first || ncx !== cx || ncz !== cz) {
      cx = ncx;
      cz = ncz;
      column = world.getColumn(cx, cz);
      first = false;
    }
    // No column: what the world says there (0, air).
    if (!column) return each(x, y, z);
    local.set(x & 15, y, z & 15);
    return column.getBlockStateId(local);
  };
}

/**
 * Along a ray from the eyes (a unit direction), through the grid's sections of 16 blocks up to `tMax`: where the ray
 * leaves the last section on its way that may hold a wanted cell, or -1 when none does.
 */
function lastSectionExit(eye: Vec3, dx: number, dy: number, dz: number, tMax: number, grid: SectionGrid): number {
  const ey = eye.y - grid.minY;
  let sx = Math.floor(eye.x / 16);
  let sy = Math.floor(ey / 16);
  let sz = Math.floor(eye.z / 16);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(16 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(16 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(16 / dz) : Infinity;
  let tMaxX = dx !== 0 ? Math.abs(((dx > 0 ? (sx + 1) * 16 : sx * 16) - eye.x) / dx) : Infinity;
  let tMaxY = dy !== 0 ? Math.abs(((dy > 0 ? (sy + 1) * 16 : sy * 16) - ey) / dy) : Infinity;
  let tMaxZ = dz !== 0 ? Math.abs(((dz > 0 ? (sz + 1) * 16 : sz * 16) - eye.z) / dz) : Infinity;
  let last = -1;
  let t = 0;
  while (t <= tMax) {
    const exit = Math.min(tMaxX, tMaxY, tMaxZ);
    if (grid.has(sx, sy, sz)) last = exit;
    // Where the ray leaves through an edge or a corner (two crossings at once, to the rounding), the block walk may
    // cross them in the other order and pass a cell of a section beside: those count as on the way too.
    const nearX = tMaxX - exit < 1e-6;
    const nearY = tMaxY - exit < 1e-6;
    const nearZ = tMaxZ - exit < 1e-6;
    if (+nearX + +nearY + +nearZ > 1 && exit <= tMax) {
      for (let m = 1; m < 8; m++) {
        if ((m & 1 && !nearX) || (m & 2 && !nearY) || (m & 4 && !nearZ)) continue;
        if (grid.has(sx + (m & 1 ? stepX : 0), sy + (m & 2 ? stepY : 0), sz + (m & 4 ? stepZ : 0))) last = Math.max(last, exit);
      }
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      sx += stepX;
      tMaxX += tDeltaX;
    } else if (tMaxY < tMaxZ) {
      sy += stepY;
      tMaxY += tDeltaY;
    } else {
      sz += stepZ;
      tMaxZ += tDeltaZ;
    }
    t = exit;
  }
  return last;
}
