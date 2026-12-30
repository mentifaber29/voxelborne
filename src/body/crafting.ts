import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Recipe } from "prismarine-recipe";
import { Vec3 } from "vec3";
import { matchesName } from "../core/conditions";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine, place, type PlaceResult } from "./blocks";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { isEndRun } from "./bowLock";
import { bedRoomKnobs, clearRoomFor, freeForPlacing } from "./placeRoom";
import { gained, inventoryCount } from "./items";
import { recipesFor, requireItem, type RecipeInfo } from "./knowledge";
import { GoalReach, REACH, goWithinReach } from "./nav";
import { blockSight, eyesOf } from "./vanilla";
import { cutsPickaxeWood, firstOfItsKind, pickaxeWoodWords, woodKind, woodReserveKnobs } from "./woodReserve";
import { netherEnteredOf } from "./netherFirstFood";
import { craftResultFits, craftRoomKnobs, noRoomWords } from "./craftRoom";
import { freeSlotsOf, makeRoom, roomWords, withRoomPurpose, type RoomMade } from "./makeRoom";
import { STEWS, STEW_FREE_SLOTS } from "./food";
import { closeOpenWindow, closeWhenGivenUp, lateWindowKnobs } from "./windows";
import { programCode } from "./calls";
import { noteBodyCraft } from "./craftWindow";
import { mixedPlanksOn, mixedPlanksRecipe } from "./mixedPlanks";
import { stationRefusal } from "./wayOut";
import { waitingOnPurpose } from "./standstill";
import { TABLE_KEPT_WORDS, cutsTableWood, leftTableToFetch, tableFetchAtCraft, tableFetchWay, tableFetchWords, tableKitKnobs, tableReserveWords, tableRoundWhy, tableWood, tableWoodPlaceRefusal, tableWoodSpare, type LeftNear, type LeftTable } from "./tableKit";
import { RAW_TO_COOKED, backUnsafe, bodyCookingAt, cookBeside, creditOreSmelted, digBack, loadOutputFor, nicheCell, noteSmeltLeft, releaseBodyLoad, smeltedOf, tableHoleCell, takeBackFor, type NicheLook } from "./cook";
import { smeltInputFor } from "./smeltFrom";
import { smeltKeepKnobs, smeltShort, smeltUses } from "./smeltKeep";
import { woodChainKnobs, woodChainPlan } from "./woodChain";
import { reactingOf } from "./reacting";
import { fetchUnderGhastWhy } from "./blastFloor";

/** How far the bot walks on its own to a crafting table or furnace that already stands somewhere, when it can get none where it is. */
const STATION_SEARCH = 16;

/**
 * 6s, the owner's rule (2026-11-21): a remembered table or furnace is used only when it is near. One at
 * hand (in reach and sight) is used where the bot stands; one within STATION_WALK and at most
 * STATION_LEVELS up or down is walked to when the way there is at most STATION_WAY blocks and digs and
 * builds nothing. Otherwise the body sets down a carried one, or makes one (a table of 4 planks or a log,
 * a furnace of 8 cobblestone), uses it and takes it back: in a cave it does not go up to the surface to
 * craft. Only when it can do neither does it walk to one further off (within STATION_SEARCH), as before.
 * The memory's digest and observation call the others "far" (memory/digest.ts) with the same numbers.
 */
export const STATION_WALK = 12;
export const STATION_LEVELS = 3;
export const STATION_WAY = 20;
/** How long the planner may look for the way to a station (it blocks the event loop in slices). */
const STATION_WAY_MS = 800;

/** A station for one craft or smelt: at hand, a short walk away, or only one further off (or none). */
interface StationFound {
  near: Block | null;
  walk: boolean;
  far: Block | null;
}

/** The ways to get a crafting table where the bot stands when none is near. */
export type TablePlan = { how: "carried" } | { how: "planks"; planks: string } | { how: "log"; log: string; planks: string } | { how: "mixed"; spent: Record<string, number> };

function stationBlocks(bot: Bot, blockName: string): Block[] {
  const id = bot.registry.blocksByName[blockName]?.id;
  if (id === undefined || typeof bot.findBlocks !== "function") return [];
  const feet = bot.entity.position;
  return bot
    .findBlocks({ matching: id, maxDistance: STATION_SEARCH, count: 8 })
    .map((p) => bot.blockAt(p))
    .filter((b): b is Block => !!b)
    .sort((a, b) => a.position.distanceTo(feet) - b.position.distanceTo(feet));
}

function atHand(bot: Bot, pos: Vec3): boolean {
  return "sight" in blockSight(bot.world, eyesOf(bot), pos);
}

type PlannedNode = { x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] };

/** Whether the way to where `pos` is in reach and sight is short (STATION_WAY) and digs and builds nothing. */
export async function shortWayTo(bot: Bot, pos: Vec3): Promise<boolean> {
  const pf = bot.pathfinder as unknown as { movements?: unknown; getPathFromTo?: (m: unknown, s: Vec3, g: unknown, o: unknown) => Generator<{ result: { status: string; path: PlannedNode[] } }> } | undefined;
  if (!pf?.movements || typeof pf.getPathFromTo !== "function") return false;
  try {
    const gen = pf.getPathFromTo(pf.movements, bot.entity.position, new GoalReach(pos, REACH, bot.world), { timeout: STATION_WAY_MS });
    let r = gen.next().value?.result;
    while (r && r.status === "partial") {
      await new Promise((resolve) => setImmediate(resolve));
      r = gen.next().value?.result;
    }
    if (!r || r.status !== "success") return false;
    let length = 0;
    let from: { x: number; y: number; z: number } = bot.entity.position.floored();
    for (const node of r.path) {
      if ((node.toBreak?.length ?? 0) > 0 || (node.toPlace?.length ?? 0) > 0) return false;
      length += Math.hypot(node.x - from.x, node.y - from.y, node.z - from.z);
      from = node;
    }
    return length <= STATION_WAY;
  } catch {
    return false;
  }
}

/** Whether a station at `pos` is near enough to walk to (before the way is planned). */
export function withinStationWalk(feet: { x: number; y: number; z: number }, pos: { x: number; y: number; z: number }): boolean {
  const dy = pos.y - Math.floor(feet.y);
  return Math.hypot(pos.x + 0.5 - feet.x, pos.y + 0.5 - feet.y, pos.z + 0.5 - feet.z) <= STATION_WALK && Math.abs(dy) <= STATION_LEVELS;
}

/** The table or furnace to use: at hand, else a short walk away, else the nearest further off (null: none within 16). */
async function findStation(bot: Bot, blockName: string, order: (blocks: Block[]) => Block[] = (b) => b): Promise<StationFound> {
  const blocks = order(stationBlocks(bot, blockName));
  const hand = blocks.find((b) => atHand(bot, b.position));
  if (hand) return { near: hand, walk: false, far: null };
  for (const b of blocks.filter((s) => withinStationWalk(bot.entity.position, s.position)).slice(0, 3)) {
    if (await shortWayTo(bot, b.position)) return { near: b, walk: true, far: null };
  }
  return { near: null, walk: false, far: blocks[0] ?? null };
}

/** How many of the item the recipes make from `inventory`, one craft at a time, up to `count` (more when one craft yields several). */
export function craftsFrom(inventory: Record<string, number>, recipes: readonly Pick<RecipeInfo, "ingredients" | "yields">[], count: number): number {
  const have = { ...inventory };
  let made = 0;
  for (let guard = 0; made < count && guard < 1000; guard++) {
    const recipe = recipes.find((r) => Object.entries(r.ingredients).every(([name, n]) => (have[name] ?? 0) >= n));
    if (!recipe) break;
    for (const [name, n] of Object.entries(recipe.ingredients)) have[name] = (have[name] ?? 0) - n;
    made += recipe.yields;
  }
  return made;
}

const less = (inventory: Record<string, number>, spent: Record<string, number>): Record<string, number> => {
  const out = { ...inventory };
  for (const [name, n] of Object.entries(spent)) out[name] = (out[name] ?? 0) - n;
  return out;
};

/**
 * How to get a crafting table where the bot stands for `count` of an item: the one carried, else one of
 * 4 planks of a kind, else one of a log (4 planks) of a kind, each only when what is left still makes as
 * many of the item as before (and leaves `keep` whole: what a smelt needs). Null when none does. 19g4
 * (tableKit.ts craft, `mixed`): before the log, 4 planks of mixed kinds (the kinds with the fewest first, as
 * mixedPlanks.ts lays them): the 4 planks' worth kept with no table carried is any kinds.
 */
export function tablePlan(inventory: Record<string, number>, recipes: readonly Pick<RecipeInfo, "ingredients" | "yields">[], count: number, keep: Record<string, number> = {}, mixed = tableKitKnobs.craft && mixedPlanksOn()): TablePlan | null {
  const free = less(inventory, keep);
  if ((free.crafting_table ?? 0) > 0) return { how: "carried" };
  const target = Math.min(count, craftsFrom(free, recipes, count));
  if (target <= 0) return null;
  const enough = (spent: Record<string, number>): boolean => craftsFrom(less(free, spent), recipes, count) >= target;
  const kinds = Object.entries(free).sort((a, b) => b[1] - a[1]);
  for (const [name, n] of kinds) {
    if (/_planks$/.test(name) && name !== "bamboo_planks" && n >= 4 && enough({ [name]: 4 })) return { how: "planks", planks: name };
  }
  if (mixed) {
    const spent: Record<string, number> = {};
    let need = 4;
    for (const [name, n] of kinds.filter(([k, c]) => /_planks$/.test(k) && k !== "bamboo_planks" && c > 0).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))) {
      if (need === 0) break;
      const take = Math.min(n, need);
      spent[name] = take;
      need -= take;
    }
    if (need === 0 && Object.keys(spent).length > 1 && enough(spent)) return { how: "mixed", spent };
  }
  for (const [name, n] of kinds) {
    const kind = /_(log|stem)$/.test(name) ? woodKind(name) : null;
    if (kind && n >= 1 && enough({ [name]: 1 })) return { how: "log", log: name, planks: `${kind}_planks` };
  }
  return null;
}

/** The furnace's stone: 8 of one kind make one (cobbled deepslate and blackstone as cobblestone). */
const FURNACE_STONES = ["cobblestone", "cobbled_deepslate", "blackstone"];

/** Whether a furnace can be made of what is carried beyond `keep`: 8 of one of the stones. */
export function furnaceStone(inventory: Record<string, number>, keep: Record<string, number> = {}): string | null {
  const free = less(inventory, keep);
  return FURNACE_STONES.find((s) => (free[s] ?? 0) >= 8) ?? null;
}

const AIR = new Set(["air", "cave_air", "void_air"]);
/** Blocks a click opens (placing against them would open them instead). */
const OPENS = /(chest|barrel|furnace|smoker|crafting_table|_door|_trapdoor|_gate|_bed|shulker_box|anvil|lever|_button|enchanting_table|brewing_stand|hopper|dispenser|dropper|loom|cartography_table|smithing_table|stonecutter|grindstone|lectern|bell)$/;
const LIQUID = /^(water|lava|bubble_column)$/;

/** The station's own context: no "placed" event, so memory does not keep a station that is taken back. */
function quiet(ctx: ActionContext): ActionContext {
  return { ...ctx, report: undefined };
}

function hasPickaxe(bot: Bot): boolean {
  return bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"));
}

/**
 * Sets a carried table or furnace down beside the bot without a walk, as cook.ts sets its station: a cell
 * within 3 on solid ground with air over it (never water or lava, which fill no air cell), not in a
 * passage one block wide (it would wall the way), its ground's face in reach and in sight; else in a niche
 * dug into the wall beside the feet (cook.ts's nicheCell: sealed all round, no liquid touching it). carry1: a crafting
 * table with no pickaxe carried, last, a niche in stone dug by hand (placeRoom.ts tableHoleByHand).
 */
async function setDownStation(ctx: ActionContext, item: string): Promise<Vec3> {
  const { bot } = ctx;
  // 7i: never from the water (wayOut.ts): z1q-s5's table went onto the one dry step out of the pit it was in.
  const wet = stationRefusal((p) => bot.blockAt(p), bot.entity.position, item);
  if (wet) throw new ActionError("cannot_place", wet);
  const feet = bot.entity.position.floored();
  const eyes = eyesOf(bot);
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const liquidBeside = (c: Vec3): boolean => [c.offset(1, 0, 0), c.offset(-1, 0, 0), c.offset(0, 0, 1), c.offset(0, 0, -1), c.offset(0, 1, 0)].some((o) => LIQUID.test(bot.blockAt(o)?.name ?? ""));
  const candidates: Vec3[] = [];
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dz === 0) continue;
        const cell = feet.offset(dx, dy, dz);
        const here = bot.blockAt(cell);
        const below = bot.blockAt(cell.offset(0, -1, 0));
        const above = bot.blockAt(cell.offset(0, 1, 0));
        // 14w (placeRoom.ts): thin cover (a snow layer, short grass) is room too, as the game's click replaces it.
        if (!here || !below || !above || !freeForPlacing(here) || below.boundingBox !== "block" || OPENS.test(below.name) || !freeForPlacing(above) || liquidBeside(cell)) continue;
        const corridor = [0, 1].some((up) => {
          const c = cell.offset(0, up, 0);
          return (solid(c.offset(1, 0, 0)) && solid(c.offset(-1, 0, 0))) || (solid(c.offset(0, 0, 1)) && solid(c.offset(0, 0, -1)));
        });
        if (corridor) continue;
        const top = cell.offset(0.5, 0.02, 0.5);
        const d = eyes.distanceTo(top);
        if (d > 4.5) continue;
        const hit = bot.world.raycast(eyes, top.minus(eyes).normalize(), d + 0.1) as { position?: Vec3 } | null;
        if (hit?.position && !hit.position.equals(cell.offset(0, -1, 0))) continue;
        candidates.push(cell);
      }
    }
  }
  candidates.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet));
  let last = "";
  for (const cell of candidates.slice(0, 6)) {
    try {
      const r = await place(quiet(ctx), item, cell);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code !== "cannot_place") throw error;
      last = error.message;
    }
  }
  const look: NicheLook = {
    at: (x, y, z) => {
      const b = bot.blockAt(new Vec3(x, y, z));
      return b ? { name: b.name, full: b.boundingBox === "block", hardness: (b as unknown as { hardness?: number | null }).hardness ?? null } : null;
    }
  };
  const niche = nicheCell(look, feet, hasPickaxe(bot));
  if (niche) {
    const cell = new Vec3(niche.cell.x, niche.cell.y, niche.cell.z);
    try {
      if (niche.dig) await mine(quiet(ctx), cell, { allowNoDrop: true });
      const r = await place(quiet(ctx), item, cell);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      last = error.message;
    }
  }
  // 14w, the owner's word: never "no place for a crafting table": none free and no niche, the room made (placeRoom.ts).
  if (bedRoomKnobs.dig && item === "crafting_table") {
    try {
      const room = await clearRoomFor(quiet(ctx), item, false);
      const r = await place(quiet(ctx), item, room.cells[0]);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      last = error.message;
    }
  }
  // carry1 (cook.ts tableHoleCell, placeRoom.ts tableHoleByHand; the owner's word of 2026-12-16): none of those and no pickaxe
  // carried: a crafting table's niche in a block that wants a pickaxe, dug by hand (no pickaxe made for it first: blocks.ts
  // MineOptions.handHole), never the block a pickaxe is being made for.
  const cell = tableHoleCell(bot, item);
  if (cell) {
    try {
      await mine(quiet(ctx), cell, { allowNoDrop: true, handHole: true });
      const r = await place(quiet(ctx), item, cell);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      last = error.message;
    }
  }
  throw new ActionError("cannot_place", `no spot beside the bot to set the ${item} down that leaves the way open${last ? ` (${last})` : ""}`);
}

const at = (p: { x: number; y: number; z: number }): string => `(${p.x}, ${p.y}, ${p.z})`;

/** Memory hears of a station left standing as of any block placed (a "placed" event). */
function reportLeft(ctx: ActionContext, item: string, pos: Vec3, dimension: string): void {
  try {
    ctx.report?.({ type: "placed", block: item, position: { x: pos.x, y: pos.y, z: pos.z }, dimension });
  } catch {
    // the report's trouble is not the craft's
  }
}

/**
 * Takes a station the body set down back into the inventory (cook.ts's digBack: the drop made sure of). A
 * furnace without a pickaxe drops nothing: it is left standing, and memory hears of it as of any block
 * placed (a "placed" event), as it does of one left when the dig fails or the program is stopped. 20d3 `spare`: blocks its dig
 * never breaks in the way (the table fetch's obsidian and portal frames, tableKit.ts round).
 * 19g6 (tableKit.ts arm): the arm-up's own table taken back after the sword (armUp.ts) too.
 */
export async function takeStationBack(ctx: ActionContext, pos: Vec3, item: string, spare?: readonly string[]): Promise<string> {
  const { bot } = ctx;
  const left = (why: string): string => {
    reportLeft(ctx, item, pos, normalizeDimension(bot.game?.dimension));
    // 19g2 (tableKit.ts): a table left by a cut is noted for the fetch (fetchLeftTable).
    if (item === "crafting_table" && ctx.signal.aborted) noteLeftByCut(bot, pos, normalizeDimension(bot.game?.dimension));
    return `left it standing (${why}; remembered)`;
  };
  if (item === "furnace" && !hasPickaxe(bot)) return left("no pickaxe to take a furnace back");
  if (ctx.signal.aborted) return left("stopped");
  try {
    const back = await digBack(quiet(ctx), pos, item, spare);
    return back.ok ? "took it back" : `dug it up, ${back.words}`;
  } catch (error) {
    const words = left(error instanceof Error ? error.message : String(error));
    if (ctx.signal.aborted) throw error;
    return words;
  }
}

/** What the body did for a station goes into the program's events too, where the model reads it whatever the program returns. */
function tell(ctx: ActionContext, text: string): void {
  try {
    ctx.report?.({ type: "reflex", name: "station", detail: text });
  } catch {
    // the report's trouble is not the craft's
  }
}

// ---- 9i: the table kept standing for crafts in a row -------------------------------------------------
// The owner (2026-11-24): crafting several things in a row, the bot is not to dig its table up after each one; it
// leaves it standing and takes it back after the last craft. z7d-s3 (snap 055c1fa): 32 tables dug back at 4.57 s
// each (146 s); 3 of them in the same program or body job at the same spot as the next set-down (stone_pickaxe and
// stone_sword in one program; the early gear's iron_pickaxe and iron_chestplate, its iron_boots and spare pickaxe).
// A keep belongs to one run of crafts: a program's (api.ts: the program's calls other than crafts take it back
// first, and the program's end, body.ts) or a body job's (earlyGear.ts). Without one each craft takes its table
// back at once, as since 6s: the crafts inside other calls (a smelt's furnace, the bread of gatherFood, 9f's pickaxe
// before a dig) go on with their walk at once.

/** The crafting table one run of crafts set down and keeps standing, while crafts follow. */
export interface TableKeep {
  /** 19g: `by`, the program's own call that placed it (mc.place, mc.placeNearby: tableKit.ts); unset, the body set it down (9i). */
  kept: { at: Vec3; dimension: string; crafts: number; by?: string } | null;
}

/** A keep for one run of crafts (a program's, a body job's). */
export function tableKeep(): TableKeep {
  return { kept: null };
}

/** 9i: the program calls that leave a kept table standing: the crafts, and the looks (they return at once, nothing moves). */
const KEEPS_TABLE = new Set(["craft", "observe", "inventory", "findBlocks", "blockAt", "nearbyEntities", "recipes", "toolsFor", "nearestLand"]);

/** 9i: whether a program call takes the kept table back before it runs: every call but a craft and a look. Pure. */
export function takesTableBack(call: string): boolean {
  return !KEEPS_TABLE.has(call);
}

/** 9i: after a craft at a table of the body's own in a run of crafts: kept standing for the crafts after it when the craft was done, else taken back now. Pure. */
export function keepsAfterCraft(s: { failed: boolean; aborted: boolean }): boolean {
  return !s.failed && !s.aborted;
}

/**
 * 9i: takes the kept table back (takeStationBack: dug, its drop made sure of): after the last craft of the run.
 * Cut (the signal aborted), in another dimension or out of the loaded world, it is left standing and remembered (a
 * "placed" event), as a station is since 6s; one no longer there is forgotten. Its words, said as a station event,
 * or null when none was kept.
 */
export async function releaseTable(ctx: ActionContext, keep: TableKeep | undefined, when: string): Promise<string | null> {
  const kept = keep?.kept;
  if (!keep || !kept) return null;
  keep.kept = null;
  const { bot } = ctx;
  const say = (back: string): string => {
    // 19g (tableKit.ts): one the program placed itself is taken back after its use too.
    const words = kept.by
      ? `the crafting table ${kept.by} put at ${at(kept.at)}, ${kept.crafts === 0 ? "no craft" : `${kept.crafts} craft${kept.crafts === 1 ? "" : "s"}`} at it: ${back === "took it back" ? "took it back after its use (the kit keeps one carried)" : back} (${when})`
      : `the crafting table set down at ${at(kept.at)} for ${kept.crafts} craft${kept.crafts === 1 ? "" : "s"} in a row: ${back === "took it back" ? "took it back after the last" : back} (${when})`;
    tell(ctx, words);
    return words;
  };
  const otherDimension = kept.dimension !== normalizeDimension(bot.game?.dimension);
  if (otherDimension || !bot.blockAt(kept.at)) {
    reportLeft(ctx, "crafting_table", kept.at, kept.dimension);
    return say(`left it standing (${otherDimension ? `in the ${kept.dimension}` : "out of the loaded world"}; remembered)`);
  }
  if (bot.blockAt(kept.at)?.name !== "crafting_table") return say("it is no longer there");
  try {
    return say(await takeStationBack(ctx, kept.at, "crafting_table"));
  } catch (error) {
    // Cut while digging it (takeStationBack has said where it stands to memory).
    say("left it standing (cut while digging it; remembered)");
    throw error;
  }
}

/**
 * 19g (tableKit.ts, the owner's word: a table the model placed itself is picked up again after its use): a crafting table the
 * program places (`how`: "mc.place", "mc.placeNearby") becomes the run's kept table, as 9i's own: crafts at it count it, the
 * program's next call other than a craft or a look and the program's end take it back (releaseTable); cut, it is left standing
 * and remembered. Memory hears of it only then (no "placed" event at the place). Anything else, or no run (`keep`), as before.
 */
export async function placeKept(ctx: ActionContext, keep: TableKeep | undefined, how: string, item: unknown, run: (ctx: ActionContext) => Promise<PlaceResult>): Promise<PlaceResult> {
  const name = typeof item === "string" ? item.replace(/^minecraft:/, "") : "";
  // 19g4 (tableKit.ts spend, the owner's word): with no table carried the program places no wood of the 4 planks' worth kept for one.
  const kept = tableKitKnobs.spend && tableWood({ [name]: 1 }) > 0 ? tableWoodPlaceRefusal(countInventory(ctx.bot.inventory.slots), name) : null;
  if (kept) throw new ActionError("missing_item", kept, { item: name, keptForTable: true });
  if (!keep || !tableKitKnobs.placed || name !== "crafting_table") return run(ctx);
  if (keep.kept) await releaseTable(ctx, keep, `before ${how}`);
  const report = ctx.report;
  const unsaid: ActionContext = { ...ctx, report: report ? (event) => (event.type === "placed" && event.block === "crafting_table" ? undefined : report(event)) : undefined };
  const r = await run(unsaid);
  if (r.placed.name === "crafting_table") {
    const p = r.placed.position;
    keep.kept = { at: new Vec3(p.x, p.y, p.z), dimension: normalizeDimension(ctx.bot.game?.dimension), crafts: 0, by: how };
  }
  return r;
}

// ---- 19g2: a table left by a cut, fetched when none is carried (tableKit.ts) ----------------------------------------------

/** 19g2: the crafting tables a cut left standing, by bot (newest first, at most LEFT_KEPT). */
const leftByCut = new WeakMap<Bot, LeftTable[]>();
const LEFT_KEPT = 4;

/** 19g2: a crafting table a cut left standing at `at` (takeStationBack): noted for the fetch. */
export function noteLeftByCut(bot: Bot, at: Vec3Like, dimension: string): void {
  const list = (leftByCut.get(bot) ?? []).filter((l) => !(l.dimension === dimension && l.at.x === at.x && l.at.y === at.y && l.at.z === at.z));
  leftByCut.set(bot, [{ at: { x: at.x, y: at.y, z: at.z }, dimension }, ...list].slice(0, LEFT_KEPT));
}

/**
 * 19g6 (tableKit.ts arm, armUp.ts): a crafting table of the body's own left standing on purpose (a mob near after the arm-up's
 * sword): memory hears of it (a "placed" event, as of one a cut left: takeStationBack), and it is noted for 19g2's fetch.
 */
export function leaveOwnTable(ctx: ActionContext, pos: Vec3): void {
  const dimension = normalizeDimension(ctx.bot.game?.dimension);
  reportLeft(ctx, "crafting_table", pos, dimension);
  noteLeftByCut(ctx.bot, pos, dimension);
}

/** 19g2: the tables a cut left, as noted (the tests read and clear it). */
export function leftTablesOf(bot: Bot): LeftTable[] {
  let list = leftByCut.get(bot);
  if (!list) leftByCut.set(bot, (list = []));
  return list;
}

function forgetLeft(bot: Bot, table: LeftTable): void {
  const list = leftByCut.get(bot);
  if (list) leftByCut.set(bot, list.filter((l) => l !== table));
}

/**
 * 19g2 (tableKit.ts, the owner's word of 2026-12-04): with no crafting table carried, a table a cut left standing within
 * TABLE_FETCH_NEAR is taken back (takeStationBack: the walk into reach, the dig, the drop made sure of), when it is still there,
 * a way to it is a station's (shortWayTo: at most STATION_WAY, nothing dug or built), no danger holds by 7x's rule for going back
 * (cook.ts backUnsafe) and no reaction steers the bot. Said as a station line; its words, or null when nothing was done. A table
 * found gone or fetched is forgotten; one cut again is noted again (takeStationBack); a failed dig is not tried again.
 */
export async function fetchLeftTable(ctx: ActionContext, when: string): Promise<string | null> {
  return (await fetchLeftTableWhy(ctx, when)).words;
}

/**
 * 19g2's fetch (fetchLeftTable) with why none was done. 19g3 (tableKit.ts quiet): the quiet moment's fetch passes `own`, the
 * reaction it runs in ("early_gear": no other reaction may steer the bot), and its knob (tableKitKnobs.quiet). 20d2: none while
 * the Nether helmet's gold is wanted and a table is at hand without it (netherGold.ts goldFirstWhy; docs/phases/20d2.md).
 * 10h2: none while a ghast fires at the bot where its burst takes the stand (blastFloor.ts fetchUnderGhastWhy; docs/phases/10h2.md).
 */
export async function fetchLeftTableWhy(ctx: ActionContext, when: string, opts: { own?: string; knob?: boolean } = {}): Promise<{ words: string | null; why: string }> {
  const { bot } = ctx;
  const knob = opts.knob ?? tableKitKnobs.fetch;
  const left = leftByCut.get(bot);
  const none = (why: string): { words: null; why: string } => ({ words: null, why });
  if (!left || left.length === 0) return none("no table left by a cut");
  if (!knob) return none("the fetch off");
  if (ctx.signal.aborted || !bot.entity) return none("stopped");
  const dimension = normalizeDimension(bot.game?.dimension);
  for (const l of left) {
    const block = l.dimension === dimension ? bot.blockAt(new Vec3(l.at.x, l.at.y, l.at.z)) : null;
    if (block && block.name !== "crafting_table") forgetLeft(bot, l);
  }
  const { table, why } = leftTableToFetch(leftByCut.get(bot) ?? [], { tables: inventoryCount(bot, "crafting_table"), feet: bot.entity.position, dimension, now: Date.now() }, knob);
  if (!table) return none(why);
  const pos = new Vec3(table.at.x, table.at.y, table.at.z);
  if (bot.blockAt(pos)?.name !== "crafting_table") return none("it is no longer there");
  // 20d2 (netherGold.ts goldFirstWhy, helmetAheadKnobs.goldFirst): the Nether helmet's gold first, the fetch after it. Loaded
  // when needed: netherGold.ts imports this file.
  const { goldFirstWhy } = await import("./netherGold");
  const gold = goldFirstWhy(bot);
  if (gold !== null) return none(gold);
  const steering = reactingOf(bot);
  if (steering !== null && steering !== opts.own) return none(`a reaction steers the bot (${steering})`);
  if ((bot as unknown as { vehicle?: unknown }).vehicle) return none("riding");
  const unsafe = backUnsafe(bot, { at: table.at });
  if (unsafe !== null) return none(unsafe);
  // 10h2 (blastFloor.ts blastChoreKnobs.fetch; ghastSand10h.itest's bridge): not while a ghast fires at the bot where its burst
  // takes the stand: the dig by hand holds the hand about 4 s, and the turn to the next shot heard waits for it.
  const fire = fetchUnderGhastWhy(bot);
  if (fire !== null) return none(fire);
  if (!(await shortWayTo(bot, pos))) {
    table.noWayAt = Date.now();
    return none(`no short way to it (at most ${STATION_WAY} blocks, nothing dug or built)`);
  }
  throwIfAborted(ctx);
  const distance = bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5));
  // 20d3 (tableKit.ts round, the owner's 109): on foot to where it is in reach and in sight first (the dig walks only to reach,
  // and digs what lies between: 15a's portal frame); none reached, not fetched now, and a craft makes one of the 4 planks kept.
  const way = tableFetchWay();
  if (way.walk) {
    const stuck = await walkRoundTo(ctx, pos);
    if (stuck !== null) {
      table.noWayAt = Date.now();
      return none(tableRoundWhy(stuck));
    }
  }
  // Forgotten before the dig: a cut notes it again (takeStationBack), a failed dig is not tried again.
  forgetLeft(bot, table);
  let back: string;
  try {
    back = await takeStationBack(ctx, pos, "crafting_table", way.spare);
  } catch (error) {
    tell(ctx, tableFetchWords(table.at, distance, "left it standing (cut while digging it; remembered)", when));
    throw error;
  }
  const words = tableFetchWords(table.at, distance, back, when);
  tell(ctx, words);
  return { words, why: back };
}

/**
 * 20d3 (tableKit.ts round): walks to where the block at `pos` is in reach and in sight (nav.ts goWithinReach) on foot: the bot's
 * movements with no dig, no block placed and no tower (19g2's way to a left table digs and builds nothing). Null when there (or
 * there already), else why not. Cut: thrown. 20d4 (stationBack.ts): every take-back's walk round (cook.ts digSparing), `what`.
 */
export async function walkRoundTo(ctx: ActionContext, pos: Vec3, what = "walk round to the crafting table a cut left"): Promise<string | null> {
  const { bot } = ctx;
  if (atHand(bot, pos)) return null;
  const usual = bot.pathfinder.movements;
  const foot = Object.assign(Object.create(Object.getPrototypeOf(usual)) as typeof usual, usual);
  const rules = foot as unknown as { canDig: boolean; scafoldingBlocks: number[]; allow1by1towers: boolean };
  rules.canDig = false;
  rules.scafoldingBlocks = [];
  rules.allow1by1towers = false;
  bot.pathfinder.setMovements(foot);
  try {
    await goWithinReach(ctx, pos, what);
    return null;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return error instanceof Error ? error.message.slice(0, 140) : String(error);
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}

/**
 * 19g3 (tableKit.ts quiet): the table a cut left that the quiet moment would fetch now, by 19g2's rules but the way (planned only
 * when it fetches: fetchLeftTableWhy): the knob on, no crafting table carried, the nearest noted one in the bot's dimension within
 * TABLE_FETCH_NEAR (none whose way was missing lately), still a crafting table, and 7x's danger rule clear (cook.ts backUnsafe).
 * Where and how far, or null. Reads only (the early gear's view, earlyGear.ts gearViewOf). `unsafe`: the danger rule (the tests').
 * 10h2 (blastFloor.ts fetchUnderGhastWhy; docs/phases/10h2.md): nor while a ghast fires at the bot where its burst takes the
 * stand, as the fetch reads it (the bridge's fix arm: early_gear began for a fetch that then waited, "fetched back" said first).
 */
export function leftTableNear(bot: Bot, knob = tableKitKnobs.quiet, unsafe: (bot: Bot, load: { at: Vec3Like }) => string | null = backUnsafe): LeftNear | null {
  const left = leftByCut.get(bot);
  if (!knob || !left || left.length === 0 || !bot.entity) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  const standing = left.filter((l) => l.dimension === dimension && bot.blockAt(new Vec3(l.at.x, l.at.y, l.at.z))?.name === "crafting_table");
  const { table } = leftTableToFetch(standing, { tables: inventoryCount(bot, "crafting_table"), feet: bot.entity.position, dimension, now: Date.now() }, knob);
  if (!table || unsafe(bot, { at: table.at }) !== null || fetchUnderGhastWhy(bot) !== null) return null;
  return { at: { ...table.at }, distance: bot.entity.position.distanceTo(new Vec3(table.at.x + 0.5, table.at.y + 0.5, table.at.z + 0.5)) };
}

/**
 * 9i: the program's api with each call but a craft or a look taking a kept table back first (takesTableBack), inside the
 * call: crafts in a row share one table, and the bot never walks, fights, digs or waits away from it. In the looks of
 * what is carried (inventory, observe) the kept table counts as carried: it is the bot's, and every call that could
 * use it (place, equip, ...) takes it back first; a program that returns mc.inventory() after its crafts (as most do)
 * does not read it as gone and make another.
 */
export function keepTablesFirst<T extends object>(ctx: ActionContext, keep: TableKeep, api: T, release: typeof releaseTable = releaseTable, fetch: typeof fetchLeftTable = fetchLeftTable): T {
  const out: Record<string, unknown> = { ...(api as Record<string, unknown>) };
  for (const [name, fn] of Object.entries(out)) {
    if (typeof fn !== "function" || !takesTableBack(name)) continue;
    out[name] = async (...args: unknown[]): Promise<unknown> => {
      if (keep.kept) await release(ctx, keep, `before mc.${name}`);
      // 19g2 (tableKit.ts): none kept, a table a cut left near is fetched first while none is carried.
      else await fetch(ctx, `before mc.${name}`);
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  }
  const carried = (inv: Record<string, number>): Record<string, number> => ({ ...inv, crafting_table: (inv.crafting_table ?? 0) + 1 });
  const inventory = out.inventory;
  if (typeof inventory === "function") {
    out.inventory = (...args: unknown[]): unknown => {
      const inv = (inventory as (...a: unknown[]) => Record<string, number>)(...args);
      return keep.kept && inv ? carried(inv) : inv;
    };
  }
  const observe = out.observe;
  if (typeof observe === "function") {
    out.observe = (...args: unknown[]): unknown => {
      const seen = (observe as (...a: unknown[]) => { inventory?: Record<string, number>; freeSlots?: number } | null)(...args);
      if (!keep.kept || !seen?.inventory) return seen;
      const slot = (seen.inventory.crafting_table ?? 0) === 0 && typeof seen.freeSlots === "number" ? 1 : 0;
      return { ...seen, inventory: carried(seen.inventory), ...(slot ? { freeSlots: Math.max(0, (seen.freeSlots as number) - 1) } : {}) };
    };
  }
  return out as T;
}

/** The recipe variant the bot is closest to affording, described as "need 3 oak_planks (have 1), ...". */
function describeShortfall(bot: Bot, itemName: string): string {
  const have = countInventory(bot.inventory.slots);
  const options = recipesFor(bot, itemName).map((recipe) => {
    let missing = 0;
    const parts: string[] = [];
    for (const [name, need] of Object.entries(recipe.ingredients)) {
      const got = have[name] ?? 0;
      if (got < need) missing += need - got;
      parts.push(`${need} ${name} (have ${got})`);
    }
    return { text: parts.join(", "), missing, names: Object.keys(recipe.ingredients) };
  });
  if (options.length === 0) return "";
  options.sort((a, b) => a.missing - b.missing);
  const best = options[0];
  // Wood types and the like: the game data has one recipe per variant, all of the same shape.
  const others = [...new Set(options.slice(1).flatMap((o) => o.names).filter((name) => !best.names.includes(name)))];
  const alternatives = others.length > 0 ? `; ${options.length - 1} other variants work too, e.g. with ${others.slice(0, 3).join(", ")}` : "";
  return `${best.text}${alternatives}`;
}

/**
 * Moves anything sitting in the 2x2 crafting grid back into the inventory. A craft whose clicks
 * the server rejected can strand ingredients there, where they count as neither carried nor crafted.
 */
async function emptyCraftingGrid(bot: Bot): Promise<void> {
  for (let slot = 1; slot <= 4; slot++) {
    if (!bot.inventory.slots[slot]) continue;
    try {
      await bot.putAway(slot);
    } catch {
      // best effort; the craft below reports what is missing if this did not work
    }
  }
}

/**
 * The server sends the inventory again (mineflayer's no-op click, `_syncWindow`): the client's state id,
 * slots and cursor are the server's after it; something left on the cursor goes back into the inventory.
 * 6h, measured on server 1: crafts in a row in the inventory's 2x2 grid lose step after about 7 (sticks:
 * a plank left alone in the grid made an oak_button, the rest of the stack stuck on the cursor, then
 * "missing ingredient"); craft("stick", 128) from 64 planks failed every time, four craft("stick", 32)
 * made 28 sticks; a craft after a closed villager screen failed even 2 s later. One craft at a time with
 * a sync between made 128 sticks with no failure.
 */
async function syncInventory(ctx: ActionContext, bot: Bot): Promise<void> {
  const sync = (bot as unknown as { _syncWindow?: (w: unknown) => Promise<void> })._syncWindow;
  if (typeof sync !== "function") return;
  await guarded(ctx, sync.call(bot, bot.inventory), { timeoutMs: 3000, what: "the inventory's sync" }).catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  const held = bot.inventory.selectedItem;
  if (held) {
    try {
      await bot.putSelectedItemRange(bot.inventory.inventoryStart, bot.inventory.inventoryEnd, bot.inventory, null);
    } catch {
      // best effort; the next craft's own clicks start from the cursor
    }
  }
}

/** Resolves once no inventory slot changed for 150 ms (at most 1.5 s). */
async function inventoryQuiet(ctx: ActionContext, bot: Bot): Promise<void> {
  let last = Date.now();
  const onSlot = (): void => {
    last = Date.now();
  };
  bot.inventory.on("updateSlot", onSlot);
  try {
    await waitFor(ctx, () => Date.now() - last >= 150, 1500, 25);
  } finally {
    bot.inventory.removeListener("updateSlot", onSlot);
  }
}

/** How often a craft whose result never arrived is tried again before giving up. */
const CRAFT_RETRIES = 2;

export interface CraftResult {
  crafted: { name: string; count: number };
  usedTable: boolean;
  /** 14s3 (craftWindow.ts): what a program's craft left out, the body having made it since the model's last view, in words. */
  skipped?: { count: number; words: string };
  /** 6s: no table near: what the body did for one (set down the carried one or made one, used it, took it back). */
  table?: string;
  /** chain1 (woodChain.ts): the planks and sticks the program's craft was short of, made first of the wood carried. */
  made?: string;
}

/** Inside the body: what a craft must leave whole for what comes after it (a smelt's input and fuel). */
interface CraftOptions {
  keep?: Record<string, number>;
  /** The caller says what was done in its own words (smelt): no event of the craft's own. */
  untold?: boolean;
  /** 9i: the run of crafts this one is part of: a table of the body's own is kept standing for the next (TableKeep). */
  tables?: TableKeep;
  /** 20f: the program's own craft (api.ts mc.craft): it keeps two pickaxes' wood (woodReserve.ts cutsPickaxeWood). */
  program?: boolean;
  /** 19g5 (tableKit.ts body): an emergency's craft (craftForLife: the air's door, the arm-up's sword): no fetch before a make. */
  lifeFirst?: boolean;
}

/**
 * Crafts until at least `count` of the item were made. Recipes that fit the 2x2 inventory grid need no
 * table. A recipe that needs one uses a table at hand, or one a short walk away (STATION_WALK); with
 * none near, the body sets down the table it carries or makes one (4 planks, or a log), crafts at it
 * and takes it back (6s). Only when it can do neither does it walk to one within 16 blocks. 9i: with `tables` (a run
 * of crafts in a row), the table it set down stays standing for the crafts after it (releaseTable takes it back).
 * 19g5 (tableKit.ts body): before such a make a table a cut left near is fetched (19g2's fetch), but for `lifeFirst`.
 */
export async function craft(ctx: ActionContext, itemName: unknown, count = 1, tables?: TableKeep, program = false, lifeFirst = false): Promise<CraftResult> {
  // 8x, the owner's word: stews do not stack (a slot each): room made for them as far as it goes (the model says what can
  // go, makeRoom.ts), and as many made as the room allows, STEW_FREE_SLOTS kept.
  const name = requireItem(ctx.bot.registry, itemName).name;
  if (STEWS.includes(name) && Number.isInteger(count) && count >= 1) {
    if (freeSlotsOf(ctx.bot) < count + STEW_FREE_SLOTS) await withRoomPurpose(ctx.bot, { asking: `craft ${count} ${name}`, wanted: [name] }, () => makeRoom(ctx, { asking: `craft ${count} ${name}` }));
    const fits = freeSlotsOf(ctx.bot) - STEW_FREE_SLOTS;
    if (fits < 1) throw new ActionError("failed", `no room for ${name}: ${freeSlotsOf(ctx.bot)} free slots, ${STEW_FREE_SLOTS} kept, and nothing more could go (a stew takes a slot of its own)`, { item: name });
    count = Math.min(count, fits);
  }
  const result = await craftWith(ctx, itemName, count, { ...(tables ? { tables } : {}), ...(program ? { program } : {}), ...(lifeFirst ? { lifeFirst } : {}) });
  // 14s3 (craftWindow.ts): the body's own craft between programs of a thing that does not stack, noted for the next program.
  if (programCode(ctx.bot) === null && ctx.bot.registry.itemsByName[result.crafted.name]?.stackSize === 1) noteBodyCraft(ctx.bot, result.crafted.name, result.crafted.count);
  return result;
}

/**
 * 19g5 (tableKit.ts body, the owner's word of 2026-12-04: "not for the air door or any other emergency craft",
 * life first): an emergency's craft (the air's door, doorAir.ts; the arm-up's sword, armUp.ts, the defend's rearm too). As
 * craft, but a table it must make is made at once: no table a cut left is fetched first.
 */
export function craftForLife(ctx: ActionContext, itemName: unknown, count = 1): Promise<CraftResult> {
  return craft(ctx, itemName, count, undefined, false, true);
}

async function craftWith(ctx: ActionContext, itemName: unknown, count: number, options: CraftOptions): Promise<CraftResult> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, itemName);
  if (!Number.isInteger(count) || count < 1) {
    throw new ActionError("invalid_argument", `craft count must be a positive integer, got ${String(count)}`);
  }
  // chain1 (woodChain.ts, the owner's word): the program's craft makes the planks and sticks it is short of from the wood
  // carried first, as a player with the recipe book; each a craft of its own in the grid, with its reserves (craftAt).
  if (options.program && woodChainKnobs.on && bot.recipesAll(item.id, null, true).length > 0) {
    const plan = woodChainPlan(recipesFor(bot, item.name), countInventory(bot.inventory.slots), count, (name) => bot.registry.itemsByName[name] !== undefined);
    if (plan) {
      if ([1, 2, 3, 4].some((slot) => bot.inventory.slots[slot])) await ctx.hand.run(() => emptyCraftingGrid(bot));
      const ownTable = inventoryCount(bot, "crafting_table") > 0 || !!options.tables?.kept;
      try {
        for (const step of plan.steps) {
          const stepItem = requireItem(bot.registry, step.item);
          await craftAt(ctx, stepItem, step.count, null, step.item === "stick" ? step.from : undefined, undefined, ownTable, true);
        }
      } catch (error) {
        if (error instanceof ActionError) throw new ActionError(error.code, `${error.message} (making the planks and sticks of mc.craft("${item.name}") first: ${plan.words.replace(/^made first: /, "")})`, error.data);
        throw error;
      }
      try {
        return { ...(await craftWithout(ctx, item.name, count, options)), made: plan.words };
      } catch (error) {
        if (error instanceof ActionError) throw new ActionError(error.code, `${error.message} (${plan.words})`, error.data);
        throw error;
      }
    }
  }
  return craftWithout(ctx, item.name, count, options);
}

async function craftWithout(ctx: ActionContext, itemName: unknown, count: number, options: CraftOptions): Promise<CraftResult> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, itemName);
  const allRecipes = bot.recipesAll(item.id, null, true);
  if (allRecipes.length === 0) {
    throw new ActionError("no_recipe", `${item.name} cannot be crafted; it has to be mined, smelted or found`, { item: item.name });
  }

  // Ingredients stranded in the grid by an earlier craft would otherwise count as missing.
  if ([1, 2, 3, 4].some((slot) => bot.inventory.slots[slot])) {
    await ctx.hand.run(() => emptyCraftingGrid(bot));
  }

  const tableHint = "a crafting table: none near, and making one here needs 4 planks or a log beyond what the craft uses";
  // Ingredients come first: without them a table would not help either. 14d: planks of mixed kinds as a player lays them
  // (mixedPlanks.ts), where no variant of one kind fits.
  if (bot.recipesFor(item.id, null, 1, true).length === 0 && !mixedPlanksRecipe(bot, item.id, true)) {
    const also = allRecipes.every((r) => r.requiresTable) && stationBlocks(bot, "crafting_table").length === 0 && (inventoryCount(bot, "crafting_table") === 0) ? "; it also needs a crafting table (4 planks)" : "";
    throw new ActionError("missing_ingredients", `cannot craft ${item.name}: one craft needs ${describeShortfall(bot, item.name)}${also}`, { item: item.name });
  }
  const tables = options.tables;
  // 19g (tableKit.ts): a table of the bot's own, carried or the run's standing (9i's, or one the program placed): without one
  // the craft keeps the last 4 planks' worth of wood for one (craftAt). In the inventory's grid every craft; at a table standing
  // near only a run's (a program's, a body job's with its keep): the body's other crafts at a table there set it down
  // themselves for that craft (the bed, the air's door, the cook's furnace) and take it back or leave it on purpose.
  const ownTable = (): boolean => inventoryCount(bot, "crafting_table") > 0 || !!tables?.kept;
  const atStation = (): boolean | undefined => (tables ? ownTable() : undefined);
  if (bot.recipesFor(item.id, null, 1, null).length > 0 || (bot.recipesFor(item.id, null, 1, true).length === 0 && mixedPlanksRecipe(bot, item.id, false))) {
    return { crafted: await craftAt(ctx, item, count, null, undefined, undefined, ownTable(), options.program), usedTable: false };
  }

  const found = await findStation(bot, "crafting_table");
  if (found.near) {
    if (found.walk) await goWithinReach(ctx, found.near.position, "reach the crafting table");
    // 9i: the table kept standing from the craft before (the run's own): one craft more at it.
    const kept = tables?.kept && found.near.position.equals(tables.kept.at) ? tables.kept : null;
    const crafted = await craftAt(ctx, item, count, bot.blockAt(found.near.position), undefined, undefined, atStation(), options.program);
    if (kept) kept.crafts += 1;
    // 19g: one the program placed itself, said as such.
    const words = kept ? (kept.by ? `at the crafting table ${kept.by} put at ${at(kept.at)} (taken back after its use)` : `at the crafting table kept standing at ${at(kept.at)} from the craft before`) : null;
    return { crafted, usedTable: true, ...(words ? { table: words } : {}) };
  }
  // 9i: the kept table not near (the bot moved off it): taken back first, so that the one set down here is that one.
  if (tables?.kept) await releaseTable(ctx, tables, `not near for mc.craft("${item.name}")`);
  let plan = tablePlan(countInventory(bot.inventory.slots), recipesFor(bot, item.name), count, options.keep ?? {});
  // 19g4 (tableKit.ts craft, the owner's word): the program's craft makes a table only once none a cut left can be fetched now:
  // one that 19g2's fetch takes (within 16, a short way, 7x's danger rule clear) is fetched first, the make only when none came.
  // 19g5 (tableKit.ts body, the owner's word): the body's own crafts too, in the reaction that runs them; an emergency's never.
  const fetchFirst = plan && plan.how !== "carried" ? tableFetchAtCraft({ item: item.name, program: options.program === true, lifeFirst: options.lifeFirst === true, reacting: reactingOf(bot) }) : null;
  if (fetchFirst) {
    const got = await fetchLeftTableWhy(ctx, fetchFirst.when, { knob: true, ...(fetchFirst.own ? { own: fetchFirst.own } : {}) });
    if (got.why === "took it back" && inventoryCount(bot, "crafting_table") > 0) plan = { how: "carried" };
  }
  if (plan) {
    try {
      return await craftAtOwnTable(ctx, item, count, plan, options.untold === true, tables, options.program);
    } catch (error) {
      // No spot to set it down: one further off still does (the table made meanwhile stays carried).
      if (!(error instanceof ActionError) || error.code !== "cannot_place" || !found.far) throw error;
    }
  }
  if (found.far) {
    await goWithinReach(ctx, found.far.position, "reach the crafting table");
    return { crafted: await craftAt(ctx, item, count, bot.blockAt(found.far.position), undefined, undefined, atStation(), options.program), usedTable: true };
  }
  throw new ActionError("needs_crafting_table", `${item.name} needs ${tableHint}`, { item: item.name });
}

/**
 * 6s: a table of the body's own for this craft: the carried one, or one made of 4 planks (of a log
 * first), set down beside the bot (setDownStation), the item crafted at it, the table taken back. 9i: with a run of
 * crafts (`tables`) and the craft done, the table is left standing for the crafts after it instead (keepsAfterCraft).
 */
async function craftAtOwnTable(ctx: ActionContext, item: { id: number; name: string }, count: number, plan: TablePlan, untold = false, tables?: TableKeep, program?: boolean): Promise<CraftResult> {
  const { bot } = ctx;
  const tableItem = requireItem(bot.registry, "crafting_table");
  let made = "set down the one carried";
  if (plan.how === "log") {
    await craftAt(ctx, requireItem(bot.registry, plan.planks), 4, null, plan.log);
    await craftAt(ctx, tableItem, 1, null, plan.planks);
    made = `made one of 1 ${plan.log} and set it down`;
  } else if (plan.how === "planks") {
    await craftAt(ctx, tableItem, 1, null, plan.planks);
    made = `made one of 4 ${plan.planks} and set it down`;
  } else if (plan.how === "mixed") {
    // 19g4 (tableKit.ts craft): of planks of mixed kinds, laid as a player lays them (mixedPlanks.ts).
    await craftAt(ctx, tableItem, 1, null);
    made = `made one of ${Object.entries(plan.spent).map(([k, n]) => `${n} ${k}`).join(", ")} and set it down`;
  }
  const pos = await setDownStation(ctx, "crafting_table");
  let crafted: { name: string; count: number } | null = null;
  let back = "";
  let failure: unknown = null;
  try {
    const station = bot.blockAt(pos);
    if (!station || station.name !== "crafting_table") throw new ActionError("failed", `the crafting table set down at ${at(pos)} is not there`);
    crafted = await craftAt(ctx, item, count, station, undefined, undefined, undefined, program);
  } catch (error) {
    failure = error;
  } finally {
    if (tables && keepsAfterCraft({ failed: failure !== null, aborted: ctx.signal.aborted })) {
      tables.kept = { at: pos, dimension: normalizeDimension(bot.game?.dimension), crafts: 1 };
      back = "left it standing for the crafts after it (taken back after the last)";
    } else back = await takeStationBack(ctx, pos, "crafting_table");
  }
  const words = `no crafting table near: ${made} at ${at(pos)}, crafted ${crafted ? `${crafted.count} ${crafted.name}` : `no ${item.name}`} at it, and ${back}`;
  if (!untold) tell(ctx, `mc.craft("${item.name}"): ${words}`);
  if (failure) {
    if (failure instanceof ActionError && failure.code !== "aborted") throw new ActionError(failure.code, `${failure.message} (${words})`, failure.data);
    throw failure;
  }
  return { crafted: crafted as { name: string; count: number }, usedTable: true, table: words };
}

/**
 * 7v: wool dyed (vanilla since 1.20: a dye and one wool of another colour in the grid make one wool of the dye's
 * colour), `count` of the `from` wool made `to`. The game takes a wool of any other colour; minecraft-data lists one
 * of them (black wool; blue for black dye), so the recipe is the data's with that wool swapped for `from`. In the
 * inventory's grid; never the 4 strings' white wool.
 */
export async function dyeWool(ctx: ActionContext, to: string, from: string, count = 1): Promise<{ name: string; count: number }> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, to);
  const fromId = requireItem(bot.registry, from).id;
  const dyeId = bot.registry.itemsByName[`${to.replace(/_wool$/, "")}_dye`]?.id;
  if (!/_wool$/.test(to) || !/_wool$/.test(from) || to === from || dyeId === undefined) throw new ActionError("invalid_argument", `no dye makes ${from} into ${to}`);
  const base = bot.recipesAll(item.id, null, null).find((r) => !r.inShape && (r.ingredients ?? []).some((i) => i.id === dyeId));
  const listed = base?.ingredients?.find((i) => i.id !== dyeId)?.id;
  if (!base || listed === undefined) throw new ActionError("no_recipe", `no recipe dyes wool into ${to}`, { item: to });
  const swap = (id: number): number => (id === listed ? fromId : id);
  const recipe: Recipe =
    listed === fromId ? base : Object.assign(Object.create(Object.getPrototypeOf(base) as object) as Recipe, base, { ingredients: base.ingredients.map((i) => ({ ...i, id: swap(i.id) })), delta: base.delta.map((d) => ({ ...d, id: swap(d.id) })) });
  if ([1, 2, 3, 4].some((slot) => bot.inventory.slots[slot])) await ctx.hand.run(() => emptyCraftingGrid(bot));
  return craftAt(ctx, item, count, null, undefined, [recipe]);
}

/**
 * The crafts themselves at `station` (null: the inventory's grid): until `count` were made; `only`, recipes that use that
 * item; `given` (7v), these recipes instead of the data's, while the inventory holds what they take. 19g: `ownTable` given
 * (craftWith's crafts: the model's and the body's), whether the bot has a table of its own; without one no craft takes the
 * wood carried under 4 planks' worth (tableKit.ts cutsTableWood): the craft stops before it and says why. 20f: `program`, the
 * program's own craft: it keeps two pickaxes' wood (woodReserve.ts cutsPickaxeWood); and every craft stops before a result
 * with no room (craftRoom.ts), which mineflayer would throw on the ground.
 */
async function craftAt(ctx: ActionContext, item: { id: number; name: string }, count: number, station: Block | null, only?: string, given?: readonly Recipe[], ownTable?: boolean, program?: boolean): Promise<{ name: string; count: number }> {
  const { bot } = ctx;
  const onlyId = only === undefined ? undefined : bot.registry.itemsByName[only]?.id;
  const uses = (recipe: { delta: Array<{ id: number; count: number }> }): boolean => onlyId === undefined || recipe.delta.some((d) => d.id === onlyId && d.count < 0);
  const held = (id: number): number => bot.inventory.items().reduce((n, i) => n + (i.type === id ? i.count : 0), 0);
  const fits = (recipe: Recipe, n: number): boolean => recipe.delta.every((d) => d.count >= 0 || held(d.id) >= -d.count * n);
  // 14d: with no variant of one kind of planks carried, the planks of mixed kinds (mixedPlanks.ts), one craft at a time.
  const mixed = (n: number): Recipe[] => {
    if (n !== 1 || given || onlyId !== undefined) return [];
    const r = mixedPlanksRecipe(bot, item.id, station !== null);
    return r ? [r] : [];
  };
  const recipes = (n: number): Recipe[] => {
    if (given) return given.filter((r) => fits(r, n));
    const listed = bot.recipesFor(item.id, null, n, station).filter(uses);
    return listed.length > 0 ? listed : mixed(n);
  };
  const explain = (): ActionError => {
    if (bot.recipesFor(item.id, null, 1, true).length === 0) {
      return new ActionError("missing_ingredients", `cannot craft ${item.name}: one craft needs ${describeShortfall(bot, item.name)}`, { item: item.name });
    }
    return new ActionError("needs_crafting_table", `${item.name} needs a crafting table at hand`, { item: item.name });
  };
  const before = inventoryCount(bot, item.name);
  const made = (): number => inventoryCount(bot, item.name) - before;
  /** 20f2 (craftRoom.ts craftRoomKnobs.make): the room made for the result so far, and whether it may be asked again. */
  let roomMade: RoomMade | null = null;
  let roomAgain = craftRoomKnobs.make;

  const crafts = async (): Promise<void> => {
    let retries = 0;
    // 6t: in the inventory's own grid with no screen open (windows.ts): with one open, every click
    // goes to that window, and one the server no longer has (left open past a death) stalls the craft.
    if (!station) closeOpenWindow(bot);
    // 6h: the inventory as the server has it before the first click (syncInventory).
    await syncInventory(ctx, bot);
    while (made() < count) {
      throwIfAborted(ctx);
      // Between two crafts the inventory settles first, and what the last craft left in the grid
      // goes back (5f: "crafted 4 of 8 stick, then ran out ... (have 1)" in 1 of 4 runs of a body
      // test, and the same in a brain test: the next recipe was chosen from a half-updated inventory).
      if (made() > 0) {
        await inventoryQuiet(ctx, bot);
        if ([1, 2, 3, 4].some((slot) => bot.inventory.slots[slot])) await emptyCraftingGrid(bot);
      }
      const remaining = count - made();
      // Prefer one recipe that covers everything still needed; otherwise craft one at a time,
      // which lets different wood types and the like add up.
      const batch = recipes(remaining)[0];
      const recipe = batch ?? recipes(1)[0];
      if (!recipe) {
        const error = explain();
        if (made() > 0) {
          const grid = [1, 2, 3, 4].map((slot) => bot.inventory.slots[slot]?.name ?? null);
          throw new ActionError(error.code, `crafted ${made()} of ${count} ${item.name}, then ran out: ${error.message}`, { ...error.data, crafted: made(), inventory: countInventory(bot.inventory.slots), grid });
        }
        throw error;
      }
      // 19g (tableKit.ts, the owner's word): no table of the bot's own: the last 4 planks' worth of wood stays for one.
      if (ownTable !== undefined) {
        const before = countInventory(bot.inventory.slots);
        const after = { ...before };
        for (const d of recipe.delta) {
          const name = bot.registry.items[d.id]?.name;
          if (name) after[name] = (after[name] ?? 0) + d.count;
        }
        if (cutsTableWood(before, after, item.name, ownTable)) {
          if (made() > 0) throw new ActionError("missing_ingredients", `crafted ${made()} of ${count} ${item.name}, then stopped: ${tableReserveWords()}`, { item: item.name, crafted: made() });
          throw new ActionError("missing_ingredients", `cannot craft ${item.name}: ${tableReserveWords()}`, { item: item.name });
        }
      }
      // 20f (woodReserve.ts, the owner's word): the program's craft keeps two pickaxes' wood (a table's too with none of its own).
      // 20f2: in the End run only (woodReserveKnobs.endRun).
      if (program && (!woodReserveKnobs.endRun || isEndRun(bot))) {
        const own = ownTable ?? true;
        const { before: was, after: then } = stepInventories(bot, recipe);
        // wood1: a whole log kept until the End run's first way into the Nether.
        const wholeLog = woodReserveKnobs.wholeLog && isEndRun(bot) && !netherEnteredOf(bot);
        if (cutsPickaxeWood(was, then, item.name, own, woodReserveKnobs.crafts, wholeLog)) {
          const words = pickaxeWoodWords(own, wholeLog && !firstOfItsKind(was, item.name));
          if (made() > 0) throw new ActionError("missing_ingredients", `crafted ${made()} of ${count} ${item.name}, then stopped: ${words}`, { item: item.name, crafted: made() });
          throw new ActionError("missing_ingredients", `cannot craft ${item.name}: ${words}`, { item: item.name });
        }
      }
      // 20f (craftRoom.ts): no room for the result: stopped before the craft, nothing used (mineflayer would throw it on the ground).
      if (craftRoomKnobs.room) {
        const inv = bot.inventory;
        const slots = inv.slots.slice(inv.inventoryStart, inv.inventoryEnd).map((i) => (i ? { type: i.type, count: i.count, stackSize: i.stackSize } : null));
        if (!craftResultFits(slots, recipe.delta, { id: recipe.result.id, count: recipe.result.count, stackSize: bot.registry.items[recipe.result.id]?.stackSize ?? 64 })) {
          // 20f2: room asked for first (out of the hand's hold: the throw takes the hand), then this craft again.
          if (roomAgain) throw new CraftNeedsRoom(freeSlotsOf(bot));
          const words = `${noRoomWords(item.name, freeSlotsOf(bot))}${roomMade ? ` (the room asked for: ${roomWords(roomMade)})` : ""}`;
          if (made() > 0) throw new ActionError("inventory_full", `crafted ${made()} of ${count} ${item.name}, then stopped: ${words}`, { item: item.name, crafted: made() });
          throw new ActionError("inventory_full", `cannot craft ${item.name}: ${words}`, { item: item.name });
        }
      }
      // 6h: one craft per bot.craft, the inventory synced after each (syncInventory: crafts in a row lost
      // step). The recipe is still the one that covers what is left when one does.
      const expected = made() + recipe.result.count;
      try {
        await guarded(ctx, bot.craft(recipe, 1, station ?? undefined), { timeoutMs: 16500, what: `crafting ${item.name}` });
      } catch (error) {
        await syncInventory(ctx, bot);
        if (error instanceof ActionError) throw error;
        throw new ActionError("failed", `crafting ${item.name} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      // The result reaches the inventory a tick or two after bot.craft resolves. Now and then the
      // server rejects one of the clicks instead; then put the grid back in order and go again.
      const arrived = await waitFor(ctx, () => made() >= expected, 3000, 50);
      await syncInventory(ctx, bot);
      if (!arrived) {
        await emptyCraftingGrid(bot);
        retries += 1;
        if (retries > CRAFT_RETRIES) {
          throw new ActionError("failed", `crafting ${item.name} keeps falling short: ${made()} of ${count} arrived in the inventory`, { crafted: made() });
        }
      } else retries = 0;
    }
  };

  for (;;) {
    try {
      await ctx.hand.run(crafts);
      break;
    } catch (error) {
      if (!(error instanceof CraftNeedsRoom)) throw error;
      // 20f2: the room for the result: the model asked what can go (the craft's purpose and item named), the body's own throw
      // after its word (net); asked again only while each time made room (a stack of results that fills a slot each).
      const asking = `${program ? "mc.craft" : "craft"} ${count} ${item.name}: no room for its result`;
      const room = await withRoomPurpose(bot, { asking, wanted: [item.name] }, () => makeRoom(ctx, { wanted: [item.name], net: true }));
      roomMade = room;
      roomAgain = room.freeAfter > error.free;
      throwIfAborted(ctx);
    }
  }

  return { name: item.name, count: made() };
}

/** 20f2: a craft with no room for its result, thrown inside the hand's hold so that the room is made outside it. */
class CraftNeedsRoom extends Error {
  constructor(readonly free: number) {
    super("no room for the craft's result");
  }
}

/** 20f: the inventory before and after one craft of `recipe` (its delta), by item name. */
function stepInventories(bot: Bot, recipe: Recipe): { before: Record<string, number>; after: Record<string, number> } {
  const before = countInventory(bot.inventory.slots);
  const after = { ...before };
  for (const d of recipe.delta) {
    const name = bot.registry.items[d.id]?.name;
    if (name) after[name] = (after[name] ?? 0) + d.count;
  }
  return { before, after };
}

/** How many items one unit of fuel smelts. Wildcards cover the wood families. */
const FUELS: Array<[pattern: string, itemsPerUnit: number]> = [
  ["coal", 8],
  ["charcoal", 8],
  ["coal_block", 80],
  ["blaze_rod", 12],
  ["dried_kelp_block", 20],
  ["*_planks", 1.5],
  ["*_log", 1.5],
  ["*_wood", 1.5],
  ["stick", 0.5]
];

function fuelValue(name: string): number {
  return FUELS.find(([pattern]) => matchesName(pattern, name))?.[1] ?? 0;
}

/**
 * 19i, the owner's word (2026-12-04): mc.smelt never burns a blaze rod unless the program names it ({ fuel: "blaze_rod" }).
 * The rods are for the End, as the body's own cooking has kept them since 6c (cook.ts cookFuelValue); the program's smelt
 * chose the fuel of the fewest units, and a rod (12 items) went before the logs. z19b-s2 at 369.8 min: smelt("acacia_log",
 * 2) burnt a rod (4 to 3) with 13 acacia logs carried, the input no fuel for itself and 3 sticks short of 4. z19d-s5 at
 * 434.2: smelt("raw_iron", 18) burnt a rod (7 to 6; 11 smelted after the body's 7, a rod against 8 of the 21 dark oak logs
 * carried), and the run's last Nether trip went back to the fortress for the 7th. docs/phases/19i.md.
 * - keepRods: a rod only when the program names it; the line took one whenever it was the fewest units.
 * - inputAsFuel: a log smelted into charcoal burns logs of its own kind too when enough is carried for both (a player
 *   fills both slots with them; z19b-s2's case had no other fuel). The line never burnt the input.
 * - endRunRods (19i2, the owner's word of 2026-12-04, translated: "in the End run, block blaze rods as fuel
 *   completely, for the model too"): in the End run (bowLock.ts isEndRun, from the dragon goal) a rod is never fuel,
 *   named or not: { fuel: "blaze_rod" } is refused with the words why, and the no-fuel line names the rods kept. Off:
 *   19i's rule there too (a named rod burns). Outside the End run nothing changes. docs/phases/19i2.md.
 */
export const smeltFuelKnobs = { keepRods: true, inputAsFuel: true, endRunRods: true };

/** 19i2: the words of a smelt that would burn a rod in the End run. */
const RODS_KEPT_WORDS = "the blaze rods are kept for the eyes of ender in this run for the dragon";

/**
 * The fuel a smelt of `itemsToSmelt` of `input` burns, from what is carried (`have`) or the kind the program named
 * (`wanted`): the one of the fewest units that fits, the denser on a tie. Pure (19i); throws missing_item when none fits.
 * 19g4 (tableKit.ts spend, `tableKept`): with no crafting table carried, wood burns only beyond the 4 planks' worth kept for
 * one (tableWoodSpare), the wood smelted counted as going too.
 */
export function smeltFuel(have: Record<string, number>, itemsToSmelt: number, input: string, wanted?: string, endRun = false, tableKept = tableKitKnobs.spend): { name: string; count: number } {
  /** 19i2: the End run keeps every rod (endRunRods). */
  const rodsKept = smeltFuelKnobs.endRunRods && endRun;
  if (rodsKept && wanted === "blaze_rod") {
    throw new ActionError("missing_item", `blaze_rod is never fuel: ${RODS_KEPT_WORDS}; smelt with coal, charcoal, planks or logs`, { item: "fuel", kept: "blaze_rod" });
  }
  /** What of a kind may burn: the input only beyond what is smelted (19i inputAsFuel; before, none of it). */
  const plainSpare = (name: string): number => (name !== input ? (have[name] ?? 0) : smeltFuelKnobs.inputAsFuel ? (have[name] ?? 0) - itemsToSmelt : 0);
  /** 19g4: wood only beyond the table's 4 planks' worth with none carried (the input smelted counted as going). */
  let tableCut = false;
  const spare = (name: string): number => {
    const plain = plainSpare(name);
    if (!tableKept || tableWood({ [name]: 1 }) <= 0) return plain;
    const kept = Math.min(plain, tableWoodSpare(have, name, tableWood({ [input]: 1 }) > 0 ? { [input]: itemsToSmelt } : {}, true));
    if (kept < plain && kept < Math.ceil(itemsToSmelt / fuelValue(name))) tableCut = true;
    return kept;
  };
  const candidates = Object.keys(have)
    .filter((name) => fuelValue(name) > 0 && (!wanted || name === wanted))
    // 19i: a blaze rod only when named; 19i2: in the End run never.
    .filter((name) => !(name === "blaze_rod" && (rodsKept || (smeltFuelKnobs.keepRods && wanted !== "blaze_rod"))))
    .map((name) => ({ name, carried: spare(name), needed: Math.ceil(itemsToSmelt / fuelValue(name)) }))
    .filter((c) => c.carried >= c.needed)
    // Burn the fuel that wastes the least; coal before planks when both fit.
    .sort((a, b) => a.needed - b.needed || fuelValue(b.name) - fuelValue(a.name));
  if (candidates.length > 0) {
    return { name: candidates[0].name, count: candidates[0].needed };
  }
  if (wanted) {
    const needed = fuelValue(wanted) > 0 ? Math.ceil(itemsToSmelt / fuelValue(wanted)) : 0;
    const itself = wanted === input && smeltFuelKnobs.inputAsFuel;
    const haveWords = itself ? `${Math.max(0, spare(wanted))} beyond the ${itemsToSmelt} smelted` : tableCut ? `${Math.max(0, spare(wanted))} beyond the wood kept (${TABLE_KEPT_WORDS})` : `${have[wanted] ?? 0}`;
    throw new ActionError("missing_item", fuelValue(wanted) > 0 ? `need ${needed} ${wanted} as fuel, have ${haveWords}` : `${wanted} is not a known fuel`, { item: wanted });
  }
  // 19i2: in the End run the rods carried are named as kept (19i's open point 2), so the model looks for other fuel.
  const rodsWords = rodsKept && (have.blaze_rod ?? 0) > 0 ? ` (${RODS_KEPT_WORDS})` : "";
  // 19g4: wood that would have burnt but for the table's 4 planks' worth, said.
  const tableWords = tableCut ? ` (${TABLE_KEPT_WORDS})` : "";
  throw new ActionError("missing_item", `no fuel for ${itemsToSmelt} item(s): carry coal, charcoal, planks or logs${rodsWords}${tableWords}`, { item: "fuel" });
}

function chooseFuel(bot: Bot, itemsToSmelt: number, input: string, wanted?: string): { name: string; count: number } {
  return smeltFuel(countInventory(bot.inventory.slots), itemsToSmelt, input, wanted, isEndRun(bot));
}

export interface SmeltOptions {
  /** Fuel item to use. Default: whatever suitable fuel the bot carries. */
  fuel?: string;
}

export interface SmeltResult {
  smelted: Record<string, number>;
  fuelUsed: { name: string; count: number };
  /** 6s: no furnace near: what the body did for one (set down the carried one or made one, used it, took it back). */
  furnace?: string;
  /** smelt1: the item named was what smelting gives: what it is smelted from, and what went in. */
  read?: string;
}

/**
 * Smelts `count` items and takes the result, about 10 s per item. In a furnace at hand or a short walk
 * away (STATION_WALK); with none near, the body sets down the furnace it carries or makes one of 8
 * cobblestone (a table for it as craft gets one), smelts in it and takes it back with a pickaxe (6s).
 * Only when it can do neither does it walk to one within 16 blocks.
 */
export async function smelt(ctx: ActionContext, inputName: unknown, count = 1, options: SmeltOptions = {}): Promise<SmeltResult> {
  const { bot } = ctx;
  let input = requireItem(bot.registry, inputName);
  if (!Number.isInteger(count) || count < 1 || count > 64) {
    throw new ActionError("invalid_argument", `smelt count must be 1..64, got ${String(count)}`);
  }
  // smelt1 (smeltFrom.ts): an item a furnace makes, named where no input of that name is carried, is read as the output: its
  // input carried goes in (mc.smelt("iron_ingot", 3): raw_iron). `pick.read` is said in the result and in a refusal.
  const pick = smeltInputFor(input.name, countInventory(bot.inventory.slots), count);
  if (pick.input !== input.name) input = requireItem(bot.registry, pick.input);
  const readWords = pick.read ? ` (${pick.read})` : "";
  const readOf = (): { read?: string } => (pick.read ? { read: `${pick.read}: ${input.name} went in` } : {});
  // 6l: raw food the body's own load holds is taken back for the program's smelt; what the body cooked of it counts.
  // 7p: the body's raw iron too (its iron budget's load): taken back for the program's smelt as raw food is.
  // 7x: and a load of the program's own smelt cut short earlier (any input: raw gold, sand), its output counted.
  const cookedName = smeltedOf(input.name) ?? loadOutputFor(bot, input.name);
  let byBody = cookedName !== undefined && inventoryCount(bot, input.name) < count ? ((await takeBackFor(ctx, input.name))[cookedName] ?? 0) : 0;
  // 7p: raw iron the body smelted for its iron budget before this smelt (taken out already): its ingots count too.
  if (cookedName === "iron_ingot" && inventoryCount(bot, input.name) < count - byBody) byBody += creditOreSmelted(bot, count - byBody - inventoryCount(bot, input.name));
  if (byBody > 0) {
    count = Math.max(0, count - byBody);
    if (count === 0) return { smelted: { [cookedName as string]: byBody }, fuelUsed: { name: "none", count: 0 }, ...readOf() };
  }
  if (inventoryCount(bot, input.name) < count) {
    const said = byBody > 0 ? ` (the body had cooked ${byBody} of them already: ${byBody} ${cookedName} in the inventory)` : "";
    throw new ActionError("missing_item", `need ${count} ${input.name} to smelt, have ${inventoryCount(bot, input.name)}${said}${readWords}`, { item: input.name });
  }
  // 19g4 (tableKit.ts spend, the owner's word): with no table carried, wood smelted (logs into charcoal) only beyond the 4 planks' worth kept for one.
  const smeltable = tableWoodSpare(countInventory(bot.inventory.slots), input.name);
  if (smeltable < count) throw new ActionError("missing_item", `need ${count} ${input.name} to smelt, ${smeltable} may go: ${TABLE_KEPT_WORDS}; get more wood`, { item: input.name, keptForTable: true });
  const wantedFuel = options.fuel === undefined ? undefined : requireItem(bot.registry, options.fuel).name;
  let fuel = chooseFuel(bot, count, input.name, wantedFuel);

  // 6j: not the furnace the body cooks in (cook.ts) while another stands near; when it is the only one, the
  // program's smelt takes it over: the body's food and fuel out, its load forgotten (the c1 run: the body had put
  // its beef into the furnace the model had just placed, the model's smelt refused, and it waited for the body
  // in eight model turns, 4 minutes more than the control).
  const busy = bodyCookingAt(bot);
  const isBusy = (b: Block): boolean => !!busy && b.position.equals(busy.at);
  const found = await findStation(bot, "furnace", (blocks) => [...blocks].sort((a, b) => Number(isBusy(a)) - Number(isBusy(b))));
  let furnaceBlock: Block | null = found.near;
  /** A furnace of the body's own for this smelt (6s), taken back at the end. */
  let own: Vec3 | null = null;
  let made = "";
  if (!furnaceBlock) {
    // 19i: the input that is its own fuel too (inputAsFuel) is kept for both.
    const keep: Record<string, number> = { [input.name]: count };
    keep[fuel.name] = (keep[fuel.name] ?? 0) + fuel.count;
    const inv = countInventory(bot.inventory.slots);
    const carried = (inv.furnace ?? 0) > 0;
    const stone = carried ? null : furnaceStone(inv, keep);
    let why = carried ? "" : `none carried, and no 8 cobblestone (or cobbled deepslate, blackstone) beyond what the smelt uses to make one`;
    if (carried || stone) {
      try {
        if (!carried) {
          const r = await craftWith(ctx, "furnace", 1, { keep, untold: true });
          made = `made one of 8 ${stone}${r.table ? ` (for it: ${r.table})` : ""} and set it down`;
        } else made = "set down the one carried";
        own = await setDownStation(ctx, "furnace");
        furnaceBlock = bot.blockAt(own);
        if (!furnaceBlock || furnaceBlock.name !== "furnace") throw new ActionError("failed", `the furnace set down at ${at(own)} is not there`);
      } catch (error) {
        if (!(error instanceof ActionError) || !["cannot_place", "needs_crafting_table", "missing_ingredients"].includes(error.code)) throw error;
        why = error.message;
        furnaceBlock = null;
      }
    }
    if (!furnaceBlock && found.far) furnaceBlock = found.far;
    if (!furnaceBlock) throw new ActionError("needs_furnace", `no furnace near (at hand or a short walk away): ${why}`);
    // The fuel again: making the furnace's table may have taken planks.
    fuel = chooseFuel(bot, count, input.name, wantedFuel);
  }
  const takingOver = !own && isBusy(furnaceBlock);
  if (takingOver) releaseBodyLoad(bot);
  const returned: Record<string, number> = {};
  const giveBack = (item: { name: string; count: number } | null): void => {
    if (takingOver && item) returned[item.name] = (returned[item.name] ?? 0) + item.count;
  };
  const station = furnaceBlock;
  let result: Record<string, number> = {};
  let back = "";
  let failure: unknown = null;
  /** 7x: what the smelt put in the furnace and what it held as the smelt ended (smeltIn). */
  const loaded: SmeltLoaded = { put: 0, inputLeft: 0, out: 0, output: null, fuel: null };
  try {
    await goWithinReach(ctx, station.position, "reach the furnace");
    // 6l: the bot stands here 10 s an item: the body loads its own station beside it with raw food carried (cook.ts).
    await cookBeside(ctx, count * 10_000, station.position, input.name, smeltUses({ name: input.name, count }, fuel));
    result = await smeltIn(ctx, station, input, count, fuel, takingOver, giveBack, loaded, wantedFuel !== undefined);
  } catch (error) {
    failure = error;
  } finally {
    if (own) back = await takeStationBack(ctx, own, "furnace");
  }
  // 7x, the owner (2026-11-22): cut short (a reflex's flight, a death, the time limit) with its input in the furnace
  // still standing, the smelt is a load left behind: the body fetches it back once it is safe (cook.ts noteSmeltLeft).
  // z1y-s7 (35.65 min): 19 raw iron in the carried furnace at y -26, "smelted nothing in it, and left it standing".
  let leftWords = "";
  if (failure && loaded.put > 0 && loaded.inputLeft + loaded.out > 0 && (bot.blockAt(station.position)?.name ?? "furnace") === "furnace") {
    const left = noteSmeltLeft(bot, { at: { x: station.position.x, y: station.position.y, z: station.position.z }, ours: own !== null, input: input.name, inputLeft: loaded.inputLeft, out: loaded.out, output: loaded.output, fuel: loaded.fuel });
    leftWords = `${loaded.inputLeft + loaded.out} ${input.name} left smelting in it (${loaded.out} done): ${left.death ? "left at the death, the body does not fetch them" : "the body fetches them once it is safe"}`;
  }
  const words = own
    ? leftWords
      ? `no furnace near: ${made} at ${at(own)}, put ${loaded.put} ${input.name} in it, and ${back}, ${leftWords}`
      : `no furnace near: ${made} at ${at(own)}, smelted ${Object.entries(result).map(([n, c]) => `${c} ${n}`).join(", ") || "nothing"} in it, and ${back}`
    : "";
  if (own) tell(ctx, `mc.smelt("${input.name}"): ${words}`);
  else if (leftWords) tell(ctx, `mc.smelt("${input.name}"): cut short at the furnace at ${at(station.position)}, ${leftWords}`);
  if (failure) {
    if (own && failure instanceof ActionError && failure.code !== "aborted") throw new ActionError(failure.code, `${failure.message} (${words})`, failure.data);
    throw failure;
  }
  if (byBody > 0 && cookedName) result[cookedName] = (result[cookedName] ?? 0) + byBody;
  // 6j: what came back of the body's own load (its food, its fuel) is not what was smelted.
  for (const [name, n] of Object.entries(returned)) {
    result[name] = (result[name] ?? 0) - n;
    if (result[name] <= 0) delete result[name];
  }
  return { smelted: result, fuelUsed: fuel, ...(own ? { furnace: words } : {}), ...readOf() };
}

/** 7x: what a smelt put in its furnace, and what the furnace held as it ended (the input left, the output done, the fuel). */
interface SmeltLoaded {
  put: number;
  inputLeft: number;
  out: number;
  output: string | null;
  fuel: { name: string; count: number } | null;
}

/** The smelt in the furnace at hand: the fuel and the input in, the output out once all of it is done. What came into the inventory. */
async function smeltIn(
  ctx: ActionContext,
  furnaceBlock: Block,
  input: { id: number; name: string },
  count: number,
  fuel: { name: string; count: number },
  takingOver: boolean,
  giveBack: (item: { name: string; count: number } | null) => void,
  loaded: SmeltLoaded,
  fuelNamed = false
): Promise<Record<string, number>> {
  const { bot } = ctx;
  const before = countInventory(bot.inventory.slots);
  await ctx.hand.run(async () => {
    // The server sends the furnace's properties the moment the window opens, before mineflayer's
    // openFurnace has attached its own listener. It then misses the total cook time, and for a
    // furnace that has cooked before (the total does not change, so it is not sent again) its
    // `progress` stays 0 for good. Watch the raw cook progress (property 2) ourselves, from before
    // the window opens.
    const cookProgress = new Map<number, number>();
    const onProperty = (packet: { windowId: number; property: number; value: number }): void => {
      if (packet.property === 2) cookProgress.set(packet.windowId, packet.value);
    };
    bot._client.on("craft_progress_bar", onProperty);
    let furnace;
    const opening = bot.openFurnace(furnaceBlock);
    // 9t2 (docs/phases/9t2.md, windows.ts): the window come after the open was given up on (a cut) closed at once, as 8g's chest.
    const giveUp = lateWindowKnobs.furnace ? closeWhenGivenUp(opening) : () => undefined;
    try {
      furnace = await guarded(ctx, opening, { timeoutMs: 8000, what: "opening the furnace", cancel: giveUp });
    } catch (error) {
      giveUp();
      bot._client.removeListener("craft_progress_bar", onProperty);
      throw error;
    }
    const windowId = furnace.id;
    try {
      const leftover = furnace.outputItem();
      giveBack(leftover);
      if (leftover) await furnace.takeOutput();
      if (takingOver) {
        // The body's raw food and its fuel back into the inventory first: the furnace is the program's now.
        const raw = furnace.inputItem();
        if (raw && smeltedOf(raw.name) !== undefined) {
          giveBack(raw);
          await furnace.takeInput();
        }
        const fuelIn = furnace.fuelItem();
        if (fuelIn && fuelIn.name !== fuel.name) {
          giveBack(fuelIn);
          await furnace.takeFuel();
        }
      }
      const occupied = furnace.inputItem();
      if (occupied && occupied.name !== input.name) {
        throw new ActionError("failed", `the furnace is busy smelting ${occupied.name}`);
      }
      // fuel1 (smeltKeep.ts): the fuel and the input counted again before the slots are filled: one gone since it was chosen
      // (a reflex's, a drop) is refused in words, not with the library's "Can't find coal in slots" (stone1b's run 3).
      const short = smeltKeepKnobs.on ? smeltShort(countInventory(bot.inventory.slots), { name: input.name, count }, fuel, fuelNamed) : null;
      if (short) throw new ActionError("missing_item", short.words, { item: short.item });
      const fuelType = bot.registry.itemsByName[fuel.name].id;
      await furnace.putFuel(fuelType, null, fuel.count);
      await furnace.putInput(input.id, null, count);
      loaded.put = count;

      // No recipe shows as a furnace that never starts although it has fuel and input.
      const started = await waitFor(ctx, () => (cookProgress.get(windowId) ?? 0) > 0 || furnace.outputItem() !== null, 6000, 100);
      if (!started) {
        await furnace.takeInput().catch(() => undefined);
        await furnace.takeFuel().catch(() => undefined);
        loaded.put = 0;
        throw new ActionError("failed", `${input.name} cannot be smelted in a furnace`, { item: input.name });
      }
      // 10k: the furnace's time, a wait of its own (standstill.ts): the bot stands at it with the window open.
      const done = await waitingOnPurpose(bot, `smelting ${count} ${input.name}`, () => waitFor(ctx, () => (furnace.outputItem()?.count ?? 0) >= count, count * 10500 + 8000, 200));
      if (furnace.outputItem()) await furnace.takeOutput();
      if (!done) {
        throw new ActionError("timeout", `the furnace did not finish ${count} ${input.name} in time`);
      }
    } finally {
      // 7x: what the furnace holds as the smelt ends (cut short: all of it, for the load left behind).
      const inside = furnace.inputItem();
      const out = furnace.outputItem();
      const fuelNow = furnace.fuelItem();
      loaded.inputLeft = inside && inside.name === input.name ? inside.count : 0;
      loaded.out = out?.count ?? 0;
      loaded.output = out?.name ?? null;
      loaded.fuel = fuelNow ? { name: fuelNow.name, count: fuelNow.count } : null;
      // Window clicks are not acknowledged: the client shows their result at once, the server
      // applies them a tick or two later. Closing (and returning) before that would report an
      // inventory the server has not agreed to yet.
      await bot.waitForTicks(4).catch(() => undefined);
      furnace.close();
      bot._client.removeListener("craft_progress_bar", onProperty);
      await bot.waitForTicks(2).catch(() => undefined);
    }
  });
  const result = gained(before, countInventory(bot.inventory.slots));
  delete result[fuel.name];
  return result;
}
