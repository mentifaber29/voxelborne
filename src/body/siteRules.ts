// site1 (the owner's rules for a building site, 2026-12-08, after the beach village; docs/phases/site1.md).
//
// The village on the beach was built by three agents that took what it needed from where they stood. Sara's
// mc.collect("sandstone", 40, { maxDistance: 20 }) ran five times between the plots (41 blocks mined a call, the
// surface reflex twice "running out of air": the sandstone lay under the waterline), every one of them took sand
// within 24 to 48 blocks of the site, Leo's mc.digDown(61) began at (134, 61, 39), on the settlement's own ground,
// and five chests stood scattered over the site, one a pit's depth under the beach. The owner: "right now the plan
// had disfigured the whole beach for it to get resources and also always placed lots of scattered chests", and as
// rules for every build: a building's chests stand on top, nothing is gathered near the building
// ground, and nothing in or directly beside water.
//
// What code keeps of that, each with a knob (siteRulesKnobs) so that a server test measures the line of before:
//   - gather: mc.collect leaves out what lies within GATHER_MARGIN columns of a site of keepClear.ts (a planned plot,
//     a building, a road, a wall), at any height, and says so when nothing else is left; mc.digDown and mc.stripMine
//     do not begin there. In building work only (gatherBuildingOnly, round chk3, docs/phases/chk3.md; the owner's word of
//     2026-12-10, translated: "the rule of digging right at the bank is only meant to hold for buildings, and not simply
//     whenever he wants to dig something there; that has to be fixed"). site1 held it for every agent of the process once
//     a site was known (builtGuard.itest's w23 road: a survival collect of gravel from a bank 8 blocks off the road came
//     back not_found); outside building work mc.collect, mc.digDown and mc.stripMine gather near a site as before site1.
//     A building's, a road's and a wall's own cells stay guarded for every agent as before (keepClear.ts guardedAt, w17).
//   - water: in building work mc.collect leaves out a block that water touches (the hole fills, and the next one is
//     under water). Building work only: a survival task's clay and the food run's stone are taken as before.
//   - chests: in building work a chest or barrel a program sets stands on dry ground under the open sky, not in a
//     pit and not on ground planned for a building.
//   - oneStore: and beside the store that already stands within STORE_REACH, not as one more place to walk to.
//
// mc.mine at a named position is not held (a block in a doorway, a chest taken up again): what the model digs cell
// by cell near a site is said to it in words only. The decisions here are pure; api.ts asks them with the bot.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { KeptSite } from "./keepClear";

/** chk3: `gatherBuildingOnly` holds the gathering margin to building work (the owner's word of 2026-12-10); false: site1's line, every task. */
export const siteRulesKnobs = { gather: true, water: true, chests: true, oneStore: true, gatherBuildingOnly: true };

/** chk3: whether the gathering margin holds for a task: building work, or every task with gatherBuildingOnly off (site1's line). */
export function gatherHolds(building: boolean): boolean {
  return siteRulesKnobs.gather && (building || !siteRulesKnobs.gatherBuildingOnly);
}

/** How far from a site's ground nothing is gathered: a chunk's width, far enough that the site's own land stays whole. */
export const GATHER_MARGIN = 16;
/** A store that stands within this of a new chest is the site's store: the new chest goes beside it (the supply reads 24). */
export const STORE_REACH = 16;
/** Beside: a chest's own neighbour or one further (a row, a double chest). */
const BESIDE = 2;
/** How high over a chest a full block makes it a chest below ground or under a roof. */
const COVER_UP = 48;

/**
 * The rules as the model reads them where a site is planned (the planner's answer, a district's, the planning step's
 * hint): what the code keeps (mc.collect, mc.digDown, mc.stripMine, a chest's place) and what it leaves to the model
 * (mc.mine cell by cell, where the store goes). Model-facing text: measure a change.
 */
export const SITE_RULES_SAID = `The site's ground stays as it is: nothing is gathered on it or within ${GATHER_MARGIN} blocks of its buildings and roads (mc.collect leaves those blocks out, and no shaft or mine begins there), and nothing in or right beside water. The site has one store: its chests side by side on dry, open ground at its edge, on top, never below ground.`;

export interface SiteBlock {
  name: string;
  boundingBox?: string;
}
export type SiteLook = (p: Vec3) => SiteBlock | null;

const WATER = new Set(["water", "bubble_column", "kelp", "kelp_plant", "seagrass", "tall_seagrass"]);
const SIDES: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const STORES = new Set(["chest", "trapped_chest", "barrel"]);

/** What a store is made of, as an item or a block ("chest", "barrel"). */
export function isStoreKind(name: unknown): boolean {
  return typeof name === "string" && STORES.has(name.replace(/^minecraft:/, ""));
}

const at = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;
const wetBlock = (b: SiteBlock | null): boolean => !!b && WATER.has(b.name);
const full = (b: SiteBlock | null): boolean => !!b && b.boundingBox === "block" && !/leaves$/.test(b.name);

/** Water in the cell or against one of its six faces. */
export function waterAt(look: SiteLook, cell: Vec3Like): boolean {
  const c = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  return wetBlock(look(c)) || wetBlock(look(c.offset(0, 1, 0))) || wetBlock(look(c.offset(0, -1, 0))) || SIDES.some(([dx, dz]) => wetBlock(look(c.offset(dx, 0, dz))));
}

/** For what stands on the ground (a chest): water at the cell, or against the block it stands on (the bank's edge). */
export function waterAtFoot(look: SiteLook, cell: Vec3Like): boolean {
  const c = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  return waterAt(look, c) || SIDES.some(([dx, dz]) => wetBlock(look(c.offset(dx, -1, dz))));
}

export type LeftOut = "site" | "water";

/**
 * Why mc.collect leaves a block where it is, or null. `near`: the site the column lies at (keepClear.ts nearSite, null
 * when none is known); `building`: the task is building work.
 */
export function gatherLeftOut(cell: Vec3Like, o: { near: (x: number, z: number) => KeptSite | null; wet: (cell: Vec3Like) => boolean; building: boolean }): LeftOut | null {
  if (gatherHolds(o.building) && o.near(cell.x, cell.z)) return "site";
  if (siteRulesKnobs.water && o.building && o.wet(cell)) return "water";
  return null;
}

/** The nearest column to `from` that lies off every site by the margin, looked for in rings 4 apart out to 128; null when none. */
export function offTheSite(from: Vec3Like, near: (x: number, z: number) => KeptSite | null): { x: number; z: number } | null {
  const [fx, fz] = [Math.floor(from.x), Math.floor(from.z)];
  if (!near(fx, fz)) return { x: fx, z: fz };
  for (let r = 4; r <= 128; r += 4) {
    let best: { x: number; z: number; d: number } | null = null;
    for (let dx = -r; dx <= r; dx += 4) {
      for (let dz = -r; dz <= r; dz += 4) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const d = Math.hypot(dx, dz);
        if ((best === null || d < best.d) && !near(fx + dx, fz + dz)) best = { x: fx + dx, z: fz + dz, d };
      }
    }
    if (best) return { x: best.x, z: best.z };
  }
  return null;
}

/** The words of mc.collect's not_found for what it left out; "" when nothing was. */
export function leftOutWords(left: Partial<Record<LeftOut, number>>, site: string | null, off: { x: number; z: number } | null): string {
  const out: string[] = [];
  if (left.site) {
    out.push(
      `${left.site} left where they are: nothing is gathered within ${GATHER_MARGIN} blocks of a building site${site ? ` (${site})` : ""}, its ground stays as it is; go off the site first${off ? `, the nearest ground off it is about (${off.x}, ${off.z})` : ""}, and collect there`
    );
  }
  if (left.water) out.push(`${left.water} left where they are: in building work nothing is dug in or right beside water (the hole fills); take dry ones further from the water`);
  return out.map((line) => `; ${line}`).join("");
}

/** Why no shaft and no mine begins where the bot stands, or null: on a site's ground or within the margin of it, in building work (chk3). */
export function digStartRefusal(feet: Vec3Like, near: (x: number, z: number) => KeptSite | null, what: string, building: boolean): string | null {
  if (!gatherHolds(building)) return null;
  const site = near(feet.x, feet.z);
  if (!site) return null;
  const off = offTheSite(feet, near);
  return `the bot stands at ${at(feet)}, within ${GATHER_MARGIN} blocks of a building site (${site.name}): no ${what} is dug there, the site's ground stays as it is; go off the site first${off ? ` (the nearest ground off it is about (${off.x}, ${off.z}))` : ""} and dig there`;
}

/** The lowest full block over the cell (leaves are none), within COVER_UP; null under the open sky or where the world is not loaded. */
export function coverOver(look: SiteLook, cell: Vec3Like): { name: string; y: number } | null {
  const c = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  for (let dy = 1; dy <= COVER_UP; dy++) {
    const b = look(c.offset(0, dy, 0));
    if (!b) return null;
    if (full(b)) return { name: b.name, y: c.y + dy };
  }
  return null;
}

/** In a pit: ground stands over the cell's own level on all four sides within three blocks (a slope has an open side). */
export function inPit(look: SiteLook, cell: Vec3Like): boolean {
  const c = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  return SIDES.every(([dx, dz]) => [1, 2, 3].some((n) => full(look(c.offset(dx * n, 1, dz * n)))));
}

/** Whether a chest that stands at `cell` is a store a builder walks to: under the open sky and not in a pit. */
export function storeOnTop(look: SiteLook, cell: Vec3Like): boolean {
  return coverOver(look, cell) === null && !inPit(look, cell);
}

export interface ChestAsk {
  look: SiteLook;
  /** What is planned on the column (keepClear.ts keptClearAt), or null. */
  planned: (x: number, z: number) => string | null;
  /** The stores that stand near (chests and barrels a builder can use: on top, not a building's own, not shut). */
  stores: Vec3Like[];
}

/**
 * Why a chest or barrel is not set at `cell` in building work, or null. In the order a player would say it: the
 * ground is a building's, it is wet, it is below ground, and last that the site has its store already.
 */
export function chestRefusal(cell: Vec3Like, item: string, ask: ChestAsk): string | null {
  if (!siteRulesKnobs.chests) return null;
  const c = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
  const rule = `a building site's ${item}s stand on top: on dry, open ground at the edge of the site`;
  const planned = ask.planned(c.x, c.z);
  if (planned) return `${at(c)} is ground planned for ${planned}: ${rule}, beside what is planned and not on it`;
  if (waterAtFoot(ask.look, c)) return `${at(c)} is in or right beside water: ${rule}`;
  const cover = coverOver(ask.look, c);
  if (cover) return `${at(c)} lies under ${cover.name} at y ${cover.y}: ${rule}, not below ground and not under a roof (a building's own chest is part of its design)`;
  if (inPit(ask.look, c)) return `${at(c)} lies in a pit, ground stands over it on all four sides: ${rule}`;
  if (!siteRulesKnobs.oneStore || ask.stores.length === 0) return null;
  const beside = ask.stores.some((s) => Math.abs(s.x - c.x) <= BESIDE && Math.abs(s.z - c.z) <= BESIDE && Math.abs(s.y - c.y) <= 1);
  if (beside) return null;
  const nearest = [...ask.stores].sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0]!;
  const d = Math.round(Math.hypot(nearest.x - c.x, nearest.z - c.z));
  return `a store stands ${d} blocks from ${at(c)} already, at ${at(nearest)}: a building site has one store, its chests side by side, not one more place to walk to. Put the things into that one (mc.deposit), or set this ${item} within ${BESIDE} blocks of it`;
}

/**
 * The bots whose own code sets a chest just now (the leaving chest of stash.ts, right beside the bot wherever it
 * stands, for it to find again): not a store, and no rule of these asks.
 */
export const codeChests = new WeakSet<object>();
