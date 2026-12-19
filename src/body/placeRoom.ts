// Round 14w, the owner's word (2026-11-30): "Yes ok, but the first thing he should have done is craft a bed; there is no
// such thing as no way to place a crafting table, in Minecraft you can always place something somewhere, then he should
// simply have cleared a block, or dug himself down a little, and placed the crafting table and the bed there. No room for a
// crafting table makes no sense and must not happen".
//
// z14d-s4 (the line d64ef2a1, server 4), 216.4 and 217.1 min: night at the surface of a snowy plain, 3 white wool and 10
// planks carried, no monster within 8; the `sleep` reflex (nightBed.ts) refused twice, "no free spot on solid ground within
// 3 blocks for the crafting_table, nor a niche to dig beside" (blocks.ts placeNearby), and the night went on: flights, three
// ways below, the stronghold's walk underground by day (dayUp.ts). Every cell round the bot held a snow layer (the
// observation: "snow 991 @ the feet's cell", grass_block under it), and the station placers took only air for a free cell
// (placeNearby, crafting.ts setDownStation, cook.ts placeStation; nightBed.ts's bed spots took a few plants and no snow). A
// snow layer of one, short grass, a fern ... are what a block placed into them replaces, as a player's click does
// (blocks.ts REPLACEABLE: `place` takes them already). On open ground with nothing round it no niche is dug (cook.ts
// nicheCell wants a wall).
//
// So:
// - `thin`: for a crafting table, a furnace, a smoker (placeNearby's any block) and the bed, a cell holding thin cover (a snow
//   layer of one, the plants a placed block replaces) is a free cell;
// - `dig`: for the crafting table and the bed (the owner's word; a furnace the body sets down to cook waits for a spot, cook.itest's
//   tunnel), where none is free and no niche will do, the room is made, as a player makes it: the few cells beside the feet
//   the station (one) or the bed (two in a row and the two over them) needs, cleared (soft blocks by hand, stone with a
//   pickaxe; nothing a player keeps, nothing with water or lava beside it, nothing that falls in), on solid ground; where
//   that will not do at the feet's level, the floor under the feet dug one or two down first (a short hole) and the room
//   made from there;
// - `first`: the bed first at night (nightBed.ts judgeBed: it cuts into the stronghold search's walk; reflexes.ts: before
//   the way below).
// Left open: a spot with no solid ground in reach at all (a pillar's top, a block in open water): there only building
// makes ground.
//
// Round carry1 (docs/phases/carry1.md), the owner's word of 2026-12-16: "besides, for a crafting table he may also hack a
// hole by hand so that he can place it". pc4-02 (z1-complete-minecraft, vanilla perception): its last pickaxe, an iron one,
// broke at about 76 min at the bottom of a stair one wide (the model's mc.digDown(16) from y 64 to 18), in stone and diorite,
// 106 cobblestone, 2 sticks, 6 planks, 42 logs and a crafting table carried. At 75.98 min pickaxe_first and early_gear both
// ended "no spot beside the bot to set the crafting_table down that leaves the way open (no room to be made beside the bot for
// the crafting_table: no side with solid ground under it whose cells can be dug (water, lava, a drop or stone and no pickaxe),
// nor a floor to dig one down)"; the model's mc.craft and its two mc.place failed too. The free cells were the way's (6s), and
// the niche (cook.ts nicheCell) and this room took stone only with a pickaxe. From 76.7 to 78.5 min mc.pillar(20) dug the
// stone over the head by hand, pickaxe_first refused every 8 s, until a side cell at y 32 let the table down.
//
// So (tableHoleKnobs.hand, CARRY1=off: the line): with no pickaxe carried, the niche dug for a crafting table beside the feet
// (crafting.ts setDownStation's, cook.ts nicheCell: sealed all round, no liquid, nothing over it that falls in, hardness 3 at
// most) may be a block that wants a pickaxe, dug by hand (stone about 7.5 s, deepslate 15 s; blocks.ts MineOptions.handHole:
// no pickaxe made first for it, no drop wanted). Never an ore (its drop would be lost), and last: after the free cells, the
// niche of before and the room made here. The same for mc.placeNearby("crafting_table") (blocks.ts placeNearby's last way; the
// owner's word the same day: "placenearby may also place the crafting_table, making room by digging by hand. yes, to be able
// to place the crafting table the body may dig for a long time"); both through cook.ts tableHoleCell.
// Only the crafting table and only that niche: a furnace and every other item of mc.placeNearby, the room made here (roomPlan:
// its cells and the short hole's floor), the cook's niches (cook.ts nicheFor, placeStation) and every other dig keep the
// owner's rule, no stone by hand.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";

/** The round's knobs, all on; each off is the line's behaviour. */
export const bedRoomKnobs = {
  /** Thin cover (a snow layer of one, short grass ...) counts as a free cell for a station or the bed. */
  thin: true,
  /** None free: the room made (cells cleared beside the feet, or a short hole first). */
  dig: true,
  /** The bed first at night: it cuts into the stronghold search's walk, and comes before the way below. */
  first: true
};

/** carry1: with no pickaxe carried, the crafting table's niche may be dug by hand (`hand`). CARRY1=off: the line. */
export const tableHoleKnobs = { hand: (process.env.CARRY1 ?? "on").trim().toLowerCase() !== "off" };

/** carry1 (pure): whether the niche for `item` may be a block that wants a pickaxe, dug by hand: a crafting table, none carried. */
export function tableHoleByHand(item: string, pickaxe: boolean, on = tableHoleKnobs.hand): boolean {
  return on && !pickaxe && item === "crafting_table";
}

const AIR = new Set(["air", "cave_air", "void_air"]);
/** What a block placed into the cell replaces, as the game's click does (blocks.ts REPLACEABLE without the liquids and the fire). */
const THIN = new Set(["short_grass", "grass", "tall_grass", "fern", "large_fern", "dead_bush", "vine", "leaf_litter", "short_dry_grass", "tall_dry_grass", "bush", "glow_lichen", "hanging_roots", "crimson_roots", "warped_roots", "nether_sprouts"]);

/** Thin cover (pure): a plant a placed block replaces, or a snow layer of one (two and more the game keeps). */
export function thinCover(name: string, layers?: number): boolean {
  if (name === "snow") return (layers ?? 1) <= 1;
  return THIN.has(name);
}

/** The snow layers of a block (its `layers`), else undefined. */
export function layersOf(block: { name: string; getProperties?: () => Record<string, unknown> } | null | undefined): number | undefined {
  if (!block || block.name !== "snow") return undefined;
  const n = Number(block.getProperties?.().layers);
  return Number.isFinite(n) ? n : undefined;
}

/** A cell a station or a bed goes into as it is: air, or (the knob `thin`) thin cover. */
export function freeForPlacing(block: { name: string; getProperties?: () => Record<string, unknown> } | null | undefined): boolean {
  if (!block) return false;
  if (AIR.has(block.name)) return true;
  return bedRoomKnobs.thin && thinCover(block.name, layersOf(block));
}

// ---- the room made (pure) -----------------------------------------------------------------------------------------

export interface RoomBlock {
  name: string;
  /** A full block (bounding box "block"). */
  full: boolean;
  /** Its hardness; null for one nothing breaks. */
  hardness: number | null;
  layers?: number;
}
export type RoomLook = (x: number, y: number, z: number) => RoomBlock | null;

/** Never dug for room (cook.ts NO_NICHE's: what holds something, what a player keeps, what will not break; a bed). */
const KEEP = /^(bedrock|barrier|obsidian|crying_obsidian|reinforced_deepslate|end_portal_frame|spawner|trial_spawner|vault|budding_amethyst|nether_portal|end_portal)$|chest|shulker_box|_bed$|barrel|furnace|smoker|crafting_table|_door$|_trapdoor$|_gate$|anvil|enchanting_table|brewing_stand|hopper|beacon|lectern/;
/** Falls when what holds it goes (cook.ts FALLS). */
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone)$/;
const LIQUID = /^(water|lava|bubble_column)$/;
/** A ground the bed is not set on (nightBed.ts bedSpots's). */
const BAD_GROUND = /_bed$|lava|magma|campfire/;
/** The four sides, in this order. */
const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const free = (b: RoomBlock | null): boolean => !!b && (AIR.has(b.name) || thinCover(b.name, b.layers));
/** Diggable for room: not a liquid, nothing kept, soft by hand (0.8 and under), else up to 3 with a pickaxe (the owner's rule: no stone by hand). */
function diggable(b: RoomBlock | null, pickaxe: boolean): boolean {
  if (!b || LIQUID.test(b.name) || KEEP.test(b.name) || b.hardness === null) return false;
  return b.hardness <= 0.8 || (pickaxe && b.hardness <= 3);
}
const groundFor = (b: RoomBlock | null, bed: boolean): boolean => !!b && b.full && !LIQUID.test(b.name) && !KEEP.test(b.name) && !(bed && BAD_GROUND.test(b.name));

export interface RoomPlan {
  /** Where the station goes (one cell), or the bed's foot and head. */
  cells: Vec3Like[];
  /** The cells to dig first, in order (top down, near first). */
  dig: Vec3Like[];
  /** The floor under the feet dug this many down first (0, 1 or 2): the short hole (the cells then from there). */
  down: number;
}

/**
 * The room at one level (pure): for each side, the cells the station or the bed takes and the cells over them that must end
 * free (the bed's two: the game calls a bed with a block over it obstructed; the station's: only nothing falling in), each
 * free or diggable, the ground under them full, no liquid beside any cell that ends open, nothing falling onto a dug
 * column's top. The cheapest side (a soft dig 1, a hard one 2), the order of SIDES among equals.
 */
function roomAt(look: RoomLook, feet: Vec3Like, bed: boolean, pickaxe: boolean, refused: (c: Vec3Like) => boolean, floorDug: number): { cells: Vec3Like[]; dig: Vec3Like[]; cost: number } | null {
  // The hole's column (the floor dug, the bot's old feet and head over it) reads as air.
  const at = (c: Vec3Like): RoomBlock | null => (floorDug > 0 && c.x === feet.x && c.z === feet.z && c.y >= feet.y && c.y <= feet.y + floorDug + 1 ? { name: "air", full: false, hardness: 0 } : look(c.x, c.y, c.z));
  let best: { cells: Vec3Like[]; dig: Vec3Like[]; cost: number } | null = null;
  for (const [dx, dz] of SIDES) {
    const cells: Vec3Like[] = bed ? [1, 2].map((r) => ({ x: feet.x + dx * r, y: feet.y, z: feet.z + dz * r })) : [{ x: feet.x + dx, y: feet.y, z: feet.z + dz }];
    if (cells.some(refused)) continue;
    if (!cells.every((c) => groundFor(at({ x: c.x, y: c.y - 1, z: c.z }), bed))) continue;
    // The cells that end open: the bed's two and the two over them; the station's one (over it anything but a falling block).
    const open = bed ? [...cells, ...cells.map((c) => ({ x: c.x, y: c.y + 1, z: c.z }))] : cells;
    const dig: Vec3Like[] = [];
    let cost = 0;
    let ok = true;
    for (const c of open) {
      const b = at(c);
      if (free(b)) continue;
      if (!diggable(b, pickaxe)) {
        ok = false;
        break;
      }
      dig.push(c);
      cost += (b?.hardness ?? 0) <= 0.8 ? 1 : 2;
    }
    if (!ok) continue;
    // A station's cell free already in a passage one block wide is the way itself (the placers' corridor rule, 6s; cook.itest's
    // tunnel: the furnace not set into it): not that side.
    if (!bed && dig.length === 0) {
      const solid = (x: number, y: number, z: number): boolean => !!at({ x, y, z })?.full;
      const c = cells[0];
      if ([0, 1].some((up) => (solid(c.x + 1, c.y + up, c.z) && solid(c.x - 1, c.y + up, c.z)) || (solid(c.x, c.y + up, c.z + 1) && solid(c.x, c.y + up, c.z - 1)))) continue;
    }
    // No liquid beside a cell dug (it would let the water or the lava in).
    const wet = dig.some((c) => [...SIDES.map(([sx, sz]) => ({ x: c.x + sx, y: c.y, z: c.z + sz })), { x: c.x, y: c.y + 1, z: c.z }].some((n) => LIQUID.test(at(n)?.name ?? "")));
    if (wet) continue;
    // Nothing falls in: over the top of each column dug.
    const tops = new Map<string, Vec3Like>();
    for (const c of dig) {
      const k = `${c.x},${c.z}`;
      const was = tops.get(k);
      if (!was || c.y > was.y) tops.set(k, c);
    }
    if ([...tops.values()].some((c) => FALLS.test(at({ x: c.x, y: c.y + 1, z: c.z })?.name ?? ""))) continue;
    if (!best || cost < best.cost) best = { cells, dig: dig.sort((a, b) => b.y - a.y || Math.hypot(a.x - feet.x, a.z - feet.z) - Math.hypot(b.x - feet.x, b.z - feet.z)), cost };
  }
  return best;
}

/** The short hole: at most this many down. */
export const HOLE_MAX = 2;

/**
 * The room for a station (`bed` false: one cell) or the bed (two in a row) beside the feet (pure): at the feet's level, else
 * from a short hole (the floor under the feet dug one, then two down: each diggable, no liquid beside it, solid ground under
 * the hole). Null when none will do (no solid ground in reach: a pillar's top, a block in open water).
 */
export function roomPlan(look: RoomLook, feet: Vec3Like, bed: boolean, pickaxe: boolean, refused: (c: Vec3Like) => boolean = () => false): RoomPlan | null {
  const here = roomAt(look, feet, bed, pickaxe, refused, 0);
  if (here) return { cells: here.cells, dig: here.dig, down: 0 };
  for (let d = 1; d <= HOLE_MAX; d++) {
    const floor = { x: feet.x, y: feet.y - d, z: feet.z };
    const f = look(floor.x, floor.y, floor.z);
    if (!diggable(f, pickaxe)) return null;
    if (SIDES.some(([sx, sz]) => LIQUID.test(look(floor.x + sx, floor.y, floor.z + sz)?.name ?? ""))) return null;
    const under = look(floor.x, floor.y - 1, floor.z);
    if (!under?.full || LIQUID.test(under.name)) continue;
    const low = roomAt(look, floor, bed, pickaxe, refused, d);
    if (low) return { cells: low.cells, dig: low.dig, down: d };
  }
  return null;
}

// ---- the room made (acts) -----------------------------------------------------------------------------------------

function lookOf(bot: Bot): RoomLook {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (!b) return null;
    return { name: b.name, full: b.boundingBox === "block", hardness: (b as unknown as { hardness?: number | null }).hardness ?? null, layers: layersOf(b) };
  };
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/**
 * Makes the room (roomPlan) and returns its cells: the short hole first when planned (onto the cell's middle, the floor dug,
 * the drop), then the cells dug (no pickup: the room's spoil stays where it falls). Throws cannot_place with the reason when
 * no room is to be had, and a dig's own error as it comes.
 */
export async function clearRoomFor(ctx: ActionContext, what: string, bed: boolean, refused: (c: Vec3Like) => boolean = () => false): Promise<{ cells: Vec3[]; words: string }> {
  const { bot } = ctx;
  const pickaxe = bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"));
  const feet = bot.entity.position.floored();
  const plan = roomPlan(lookOf(bot), { x: feet.x, y: feet.y, z: feet.z }, bed, pickaxe, refused);
  if (!plan) {
    throw new ActionError("cannot_place", `no room to be made beside the bot for the ${what}: no side with solid ground under it whose cells can be dug (water, lava, a drop or ${pickaxe ? "blocks that do not break" : "stone and no pickaxe"}), nor a floor to dig one down`);
  }
  const { mine } = await import("./blocks");
  const words: string[] = [];
  if (plan.down > 0) {
    const { toMiddle } = await import("./nightBelow");
    const { pillar } = await import("./pillar");
    await toMiddle(ctx);
    await pillar(ctx, -plan.down);
    if (bot.entity.position.floored().y !== feet.y - plan.down) throw new ActionError("cannot_place", `the short hole for the ${what} did not get the bot ${plan.down} down at ${fmt(feet)} (at y ${bot.entity.position.floored().y})`);
    words.push(`a short hole dug ${plan.down} down`);
  }
  for (const c of plan.dig) {
    const v = new Vec3(c.x, c.y, c.z);
    const b = bot.blockAt(v);
    if (b && (AIR.has(b.name) || thinCover(b.name, layersOf(b)))) continue;
    await mine(ctx, v, { allowNoDrop: true, pickUp: false });
  }
  if (plan.dig.length > 0) words.push(`${plan.dig.length} block${plan.dig.length === 1 ? "" : "s"} cleared`);
  return { cells: plan.cells.map((c) => new Vec3(c.x, c.y, c.z)), words: `${words.join(", ")} for the ${what} at ${fmt(plan.cells[0])}` };
}
