// 6p, the owner's word (2026-11-21, translated): "If it has wool it can craft itself a bed and go to
// sleep; that should be part of a standard skill as such."
//
// A body routine, as the cooking (cook.ts) is: the model was told of beds since 4e (the prompt's death
// section: "sleep in a bed (mc.sleep) near the work ... a bed is 3 wool of one colour and 3 planks"), and
// in the z1 runs it never slept: it spent its nights in mc.wait (6l: 31.6 to 79.9 minutes of each five
// hours). So the body does it: at night at the surface of the overworld (below ground the work goes on as
// by day, and a bed there would make the respawn a cave's: 6e), between programs or cutting into a
// program's wait or walk, with no monster within the game's 8 (5 up or down), the bot
// - takes the bed it carries, or crafts one from 3 wool of one colour and 3 planks of one kind (a table
//   near, carried, or made of 4 more planks and set down, then dug back), or walks back to the bed it left
//   standing within 24;
// - sets it down beside itself (a cell on the ground with the cell beyond it free, nothing over either:
//   the head goes the way the bot faces), sleeps (bed.ts: the night skipped with every player asleep);
// - in the morning takes it up again and carries it on, unless that would leave the world spawn far away
//   as the respawn point (a bed taken up is no spawn point any more, and the game then respawns the
//   player at the world spawn: 6e's r1 respawned 6.7 km off so): then the bed stays where it stood, as
//   the respawn point near the work, and the body comes back to it the next night when it is near.
// Never in the Nether or the End (bed.ts refuses: a bed explodes there).
// 7v, the owner's word (2026-11-22): not only 3 wool of one colour: wool of mixed colours (z1y-s7: 2 white, 1 black)
// is made one colour first, the odd ones dyed with a dye carried or made (white of a bone's bone meal: woolDye.ts,
// crafting.ts dyeWool); when that cannot be, the observation's Bed line says what would do it (bedWoolLine).
// 14w (z14d-s4, 216.4 and 217.1 min on a snowy plain: "no free spot on solid ground within 3 blocks for the crafting_table";
// the owner's word, "No room for a crafting table makes no sense and must not happen"): thin cover (a snow layer of
// one, short grass) is room for the table and the bed, and where none is free the room is made (placeRoom.ts); the bed
// first: it cuts into mc.findStronghold's walk too (BED_FIRST_CALLS) and comes before the way below (reflexes.ts).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { matchesName } from "../core/conditions";
import { MONSTER_RANGE, MONSTER_RANGE_Y, NIGHT_FROM, NIGHT_TO, sleep as sleepInBed } from "./bed";
import { place, placeNearby } from "./blocks";
import { eyesInWater } from "./breathing";
import { callsInFlight } from "./calls";
import { cagePhase } from "./cagePhase";
import { thundering, underOpenSky } from "./caution";
import type { ActionContext } from "./context";
import { digBack } from "./cook";
import { craft, dyeWool } from "./crafting";
import { ActionError } from "./errors";
import { nearbyEntities } from "./observe";
import { bedRoomKnobs, clearRoomFor, layersOf, thinCover } from "./placeRoom";
import { spawnPlaceRefusal, setSpawnPoint, spawnPointOf } from "./spawnCell";
import { tellNight } from "./nightWatch";
import { sinceRespawn } from "./respawnNight";
import { woolFor, type WoolDye } from "./woolDye";

export type BedMode = "on" | "between" | "off";
/** BED_WATCH: on (default: between programs and into a wait or walk), between (between programs only), off. */
export function bedMode(env: NodeJS.ProcessEnv = process.env): BedMode {
  const v = (env.BED_WATCH ?? "").trim().toLowerCase();
  return v === "off" || v === "between" ? v : "on";
}

export type BedCarry = "auto" | "always" | "never";
/** BED_CARRY: auto (default: taken up when the world spawn is near, else left standing as the respawn point), always, never. */
export function bedCarry(env: NodeJS.ProcessEnv = process.env): BedCarry {
  const v = (env.BED_CARRY ?? "").trim().toLowerCase();
  return v === "always" || v === "never" ? v : "auto";
}

/** The reaction's time: a table made and set down, the bed crafted and set down, the night skipped (5 s, up to 30 on a slow server), the bed taken up. */
export const BED_REACTION_MS = 75000;
/** No sleep this near the morning: it comes by itself in about half a minute. */
export const TOO_LATE = 22800;
/** The body's own bed left standing is walked back to from this far. */
export const STANDING_NEAR = 24;
/** A crafting table this near is used for the bed (the craft's own reach: crafting.ts STATION_SEARCH). */
const TABLE_NEAR = 16;
/** After a sleep that did not come about (monsters, a refusal), not again for this long, doubled for each in a row (at most AGAIN_MAX_MS). */
const AGAIN_MS = 30000;
const AGAIN_MAX_MS = 240000;
/** After a night not skipped (another player awake), not again this night. */
const NOT_SKIPPED_MS = 120000;
/** A program's walk or wait cut for the bed not again for this long. */
const CUT_AGAIN_MS = 60000;
/** With the world spawn this near, the bed is taken up in the morning (auto): a respawn there is near the work too. */
export const WORLD_SPAWN_NEAR = 128;
/** A program's calls the bed may cut into: a walk, a gathering walk, a wait (as the chickens', chickens.ts). */
export const CUTTABLE_CALLS = new Set(["wait", "goTo", "collect"]);
/**
 * 14w (z14d-s4, 210.7 to 216.4 min: the night began on the stronghold's walk at the surface, mc.findStronghold in program after
 * program, and the bed's first chance came 5.7 min later, after three flights and the first way below): the bed first, also
 * into the search's walk (placeRoom.ts bedRoomKnobs.first). Its legs at the surface are a walk; its staircase and its
 * corridors are below ground, where the bed is not wanted (underOpenSky).
 */
export const BED_FIRST_CALLS = new Set(["findStronghold"]);
/** 6t: after a respawn the bed waits this long, for the mobs round the spawn to be seen. */
export const RESPAWN_LOOK_MS = 2500;
/** Cells a bed's half may go into. */
const BED_ROOM = new Set(["air", "cave_air", "short_grass", "fern", "leaf_litter", "short_dry_grass", "dead_bush"]);

export interface BedCall {
  why: string;
  /** Cutting into a program's walk or wait. */
  cut: boolean;
  /** What the sleep takes: a bed carried, the body's own bed standing near, or the makings of one. */
  use: "carried" | "standing" | "makings";
}

export interface BedMakings {
  wool: string;
  bed: string;
  /** Logs made into 4 planks each first, in this order (the bed's or the table's planks short). */
  logs: string[];
  /** The table: one near, one carried, or made (4 planks) and set down, then dug back. */
  table: "near" | "carried" | "made";
  /** 7v: the odd wool dyed to `wool` first (woolDye.ts), and the dye made for it. */
  dye?: WoolDye;
}

interface BedBook {
  quietUntil: number;
  cutQuietUntil: number;
  /** The body's own bed it left standing (the respawn point), or null. */
  standing: { at: Vec3Like; dimension: string } | null;
  /** Sleeps that did not come about in a row (the game's refusals: a monster in a cave below, say); none after a sleep. */
  refusals: number;
}

const books = new WeakMap<Bot, BedBook>();
/** A sleep under way (sleepTheNight): the makings are used up and the bed is down, but the night is still the bed's. */
const underway = new WeakSet<Bot>();
/** 6t: the bots whose deaths reset their book's waits (one listener each, whatever books come and go). */
const resetAtDeath = new WeakSet<object>();
function bookOf(bot: Bot): BedBook {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { quietUntil: 0, cutQuietUntil: 0, standing: null, refusals: 0 }));
  // 6t: a respawn is a fresh start, the bed's too: the waits after refused sleeps of the last life do not hold
  // the first night's sleep back (respawnNight.ts: at a night respawn by the bed, at once).
  if (!resetAtDeath.has(bot) && typeof (bot as { on?: unknown }).on === "function") {
    resetAtDeath.add(bot);
    bot.on("death", () => {
      const b = books.get(bot);
      if (!b) return;
      b.quietUntil = 0;
      b.cutQuietUntil = 0;
      b.refusals = 0;
    });
  }
  return book;
}

/** For the tests: the routine's memory forgotten (a new bot, a fresh start). */
export function forgetBeds(bot: Bot): void {
  books.delete(bot);
}

/** The bed item carried, or null. */
export function bedCarried(inventory: Record<string, number>): string | null {
  return Object.keys(inventory).find((name) => matchesName("*_bed", name) && (inventory[name] ?? 0) > 0) ?? null;
}

/**
 * The makings of a bed in what is carried (pure, for the tests): 3 wool of one colour (7v: or made one colour with a
 * dye carried or made: woolDye.ts), 3 planks of one kind, and a table: one near, one carried, or 4 more planks. The
 * craft takes the first recipe that fits (any kind of planks with 4 for the table), so the table is made only when,
 * whichever kind it takes, 3 of one kind stay for the bed. Logs (not stripped) are made into planks where the planks
 * are short, one at a time.
 */
export function bedMakings(inventory: Record<string, number>, tableNear: boolean): BedMakings | null {
  const choice = woolFor(inventory);
  const wool = choice.wool;
  if (!wool) return null;
  const planks: Record<string, number> = Object.fromEntries(Object.entries(inventory).filter(([name, n]) => /_planks$/.test(name) && n > 0));
  const logs = Object.entries(inventory).filter(([name, n]) => /_(log|stem)$/.test(name) && !name.startsWith("stripped_") && n > 0).map(([name, n]) => ({ name, n }));
  const fromLogs: string[] = [];
  const kinds = (): Array<[string, number]> => Object.entries(planks);
  const oneLog = (): boolean => {
    const log = logs.find((l) => l.n > 0);
    if (!log) return false;
    log.n -= 1;
    const kind = log.name.replace(/_(log|stem)$/, "_planks");
    planks[kind] = (planks[kind] ?? 0) + 4;
    fromLogs.push(log.name);
    return true;
  };
  for (let i = 0; i < 4 && !kinds().some(([, n]) => n >= 3); i++) if (!oneLog()) return null;
  if (!kinds().some(([, n]) => n >= 3)) return null;
  let table: BedMakings["table"];
  if (tableNear) table = "near";
  else if ((inventory.crafting_table ?? 0) > 0) table = "carried";
  else {
    const fits = (): boolean => {
      const options = kinds().filter(([, n]) => n >= 4);
      return options.length > 0 && options.every(([taken]) => kinds().some(([name, n]) => (name === taken ? n - 4 : n) >= 3));
    };
    for (let i = 0; i < 4 && !fits(); i++) if (!oneLog()) return null;
    if (!fits()) return null;
    table = "made";
  }
  return { wool, bed: wool.replace(/_wool$/, "_bed"), logs: fromLogs, table, ...(choice.dye ? { dye: choice.dye } : {}) };
}

export interface BedState {
  mode: BedMode;
  dimension: string;
  time: number;
  thunder: boolean;
  /** Under the open sky (caution.ts underOpenSky). */
  surface: boolean;
  busy: boolean;
  calls: string[];
  /** On the ground, digging or building nothing, the hand free. */
  free: boolean;
  fighting: boolean;
  caged: boolean;
  wet: boolean;
  riding: boolean;
  sleeping: boolean;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  use: BedCall["use"] | null;
  /** Monsters within the game's reach for a bed (8 across, 5 up or down). */
  monstersNear: number;
}

/** Bedtime: the night a bed works in (bed.ts), not in its last half minute; or a thunderstorm. */
export function bedTime(time: number, thunder: boolean): boolean {
  const t = ((time % 24000) + 24000) % 24000;
  return thunder || (t >= NIGHT_FROM && t < Math.min(NIGHT_TO, TOO_LATE));
}

/** Whether the bot goes to sleep now (pure, for the tests). */
export function judgeBed(s: BedState): BedCall | null {
  if (s.mode === "off" || s.dimension !== "overworld" || s.sleeping) return null;
  if (!bedTime(s.time, s.thunder) || !s.surface) return null;
  if (s.fighting || s.caged || s.wet || s.riding || s.use === null || s.now < s.quietUntil) return null;
  let cut = false;
  if (s.busy) {
    if (s.mode !== "on" || s.now < s.cutQuietUntil || !s.free) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUTTABLE_CALLS.has(c) || (bedRoomKnobs.first && BED_FIRST_CALLS.has(c)))) return null;
    cut = true;
  }
  // The game refuses a sleep with a monster near: the fight or the flight first, the bed after.
  if (s.monstersNear > 0) return null;
  const what = s.use === "carried" ? "a bed carried" : s.use === "standing" ? "the bed left standing near" : "the makings of a bed carried (3 wool, planks)";
  return { why: `night at the surface (time ${Math.round(s.time)}), ${what}, no monster near: sleep the night away${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`, cut, use: s.use };
}

function tableNear(bot: Bot): boolean {
  const id = bot.registry.blocksByName.crafting_table?.id;
  return id !== undefined && bot.findBlock({ matching: id, maxDistance: TABLE_NEAR }) !== null;
}

/**
 * The body's own bed standing near (and still a bed), or null; one gone is forgotten. 6t: the bed that is
 * the respawn point counts as its own (one the model set down and slept in, mc.sleep), so that at a night
 * respawn beside it the body sleeps again at once.
 */
function standingBed(bot: Bot): Vec3 | null {
  const book = bookOf(bot);
  const spawn = spawnPointOf(bot);
  const s = book.standing ?? (spawn?.kind === "bed" ? { at: spawn.cell, dimension: spawn.dimension } : null);
  if (!s || s.dimension !== normalizeDimension(bot.game?.dimension)) return null;
  const at = new Vec3(s.at.x, s.at.y, s.at.z);
  if (at.distanceTo(bot.entity.position) > STANDING_NEAR) return null;
  const block = bot.blockAt(at);
  // Not loaded: kept for when it is. Gone: forgotten.
  if (block && !matchesName("*_bed", block.name)) {
    if (book.standing) book.standing = null;
    return null;
  }
  return block ? at : null;
}

function monstersNear(bot: Bot): number {
  const p = bot.entity.position;
  return nearbyEntities(bot, { kind: "hostile", maxDistance: MONSTER_RANGE + MONSTER_RANGE_Y }).filter(
    (e) => e.name !== "phantom" && Math.hypot(e.position.x - p.x, e.position.z - p.z) <= MONSTER_RANGE + 1 && Math.abs(e.position.y - p.y) <= MONSTER_RANGE_Y
  ).length;
}

/** The routine's look this tick (Reflexes.tick, after the endermen): a sleep to start, or null. */
export function bedWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }): BedCall | null {
  const mode = bedMode();
  if (mode === "off" || !bot.entity) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld") return null;
  const thunder = thundering(bot);
  const time = bot.time?.timeOfDay ?? 6000;
  if (!bedTime(time, thunder)) return null;
  const book = bookOf(bot);
  const now = Date.now();
  if (now < book.quietUntil) return null;
  // 6t: not in the first moments after a respawn: the mobs round the spawn come into the client's view a
  // moment after it (respawnNight.itest: to the bed at once with a spider beside it, refused by the game).
  const since = sinceRespawn(bot, now);
  if (since !== null && since < RESPAWN_LOOK_MS) return null;
  if (!underOpenSky(bot)) return null;
  const inventory = countInventory(bot.inventory.slots);
  // The table looked for (a block search) only when it is what the makings lack.
  const makings = (): boolean => bedMakings(inventory, false) !== null || (bedMakings(inventory, true) !== null && tableNear(bot));
  // The bed left standing first (it holds the respawn point; the one carried stays carried), then one carried, then the makings.
  const use: BedCall["use"] | null = standingBed(bot) ? "standing" : bedCarried(inventory) ? "carried" : makings() ? "makings" : null;
  if (!use) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem;
  const call = judgeBed({
    mode,
    dimension,
    time,
    thunder,
    surface: true,
    busy: host.busy,
    calls: host.busy ? callsInFlight(bot) : [],
    free,
    fighting: host.fighting,
    caged: cagePhase(bot) !== null,
    wet: eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    sleeping: bot.isSleeping,
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    use,
    monstersNear: monstersNear(bot)
  });
  if (call?.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  return call;
}

const quiet = (ctx: ActionContext): ActionContext => ({ ...ctx, report: undefined });
const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/** The bed crafted from the makings (a table used, carried and set down, or made, set down and dug back). */
async function craftBed(ctx: ActionContext, makings: BedMakings): Promise<string> {
  const done: string[] = [];
  // 7v: the odd wool dyed first (the inventory's grid, no table): bone meal of a bone, the dye, then one wool each.
  const d = makings.dye;
  if (d) {
    if (d.boneMealToMake > 0) {
      const made = await craft(ctx, "bone_meal", d.boneMealToMake);
      done.push(`${made.crafted.count} bone_meal`);
    }
    if (d.dyeToMake > 0) {
      const made = await craft(ctx, d.dye, d.dyeToMake);
      done.push(`${made.crafted.count} ${d.dye}`);
    }
    const counts = new Map<string, number>();
    for (const from of d.from) counts.set(from, (counts.get(from) ?? 0) + 1);
    for (const [from, n] of counts) {
      await dyeWool(ctx, d.wool, from, n);
      done.push(`${n} ${from} dyed ${d.wool.replace(/_wool$/, "")} with ${d.dye}`);
    }
  }
  for (const log of makings.logs) {
    const kind = log.replace(/_(log|stem)$/, "_planks");
    await craft(ctx, kind, 4);
    done.push(`4 ${kind}`);
  }
  let tableAt: Vec3 | null = null;
  if (makings.table !== "near") {
    if (makings.table === "made") {
      await craft(ctx, "crafting_table", 1);
      done.push("a crafting table");
    }
    const placed = await placeNearby(quiet(ctx), "crafting_table");
    tableAt = new Vec3(placed.placed.position.x, placed.placed.position.y, placed.placed.position.z);
  }
  let tableLeft = "";
  try {
    await craft(ctx, makings.bed, 1);
    done.push(`a ${makings.bed}`);
  } finally {
    if (tableAt) {
      const back = await digBack(ctx, tableAt, "crafting_table").catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
        return null;
      });
      tableLeft = back?.ok ? "; the table dug back" : `; the table left at ${fmt(tableAt)}${back ? ` (${back.words})` : ""}`;
    }
  }
  return `made ${done.join(", ")}${tableLeft}`;
}

/** Where the bed goes: a cell on the ground beside the bot with the cell beyond it free (the head goes the way the bot faces), nothing over either. Nearest first. */
export function bedSpots(lookup: (x: number, y: number, z: number) => { name: string; boundingBox: string; layers?: number } | null | undefined, feet: Vec3Like, refused: (cell: Vec3Like) => boolean = () => false): Array<{ foot: Vec3Like; head: Vec3Like }> {
  const out: Array<{ foot: Vec3Like; head: Vec3Like; d: number }> = [];
  // 14w (z14d-s4's snowy plain, placeRoom.ts): thin cover (a snow layer of one, the plants a placed block replaces) is room.
  const room = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && (BED_ROOM.has(b.name) || (bedRoomKnobs.thin && thinCover(b.name, b.layers)));
  };
  const ground = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y - 1, z);
    return !!b && b.boundingBox === "block" && !/_bed$|lava|magma|campfire/.test(b.name);
  };
  const open = (x: number, y: number, z: number): boolean => lookup(x, y + 1, z)?.boundingBox === "empty";
  for (const dy of [0, -1, 1]) {
    for (let r = 1; r <= 2; r++) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const foot = { x: feet.x + dx * r, y: feet.y + dy, z: feet.z + dz * r };
        const head = { x: foot.x + dx, y: foot.y, z: foot.z + dz };
        // Between the bot and the foot nothing that would turn the click elsewhere (r 2: the cell between free at the head's level).
        if (r === 2 && lookup(feet.x + dx, feet.y + 1, feet.z + dz)?.boundingBox !== "empty") continue;
        if (![foot, head].every((c) => room(c.x, c.y, c.z) && ground(c.x, c.y, c.z) && open(c.x, c.y, c.z) && !refused(c))) continue;
        out.push({ foot, head, d: r + Math.abs(dy) * 0.5 });
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).map(({ foot, head }) => ({ foot, head }));
}

/** Sets the carried bed down beside the bot; where its foot went (14w: and the room made for it, when it was). */
async function setDown(ctx: ActionContext, bed: string, made?: { words: string }): Promise<Vec3> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string; layers?: number } | null => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox, layers: layersOf(b) } : null;
  };
  const refused = (c: Vec3Like): boolean => spawnPlaceRefusal(bot, c) !== null;
  const spots = bedSpots(lookup, feet, refused);
  let last = "";
  for (const spot of spots.slice(0, 6)) {
    // Facing the way the head goes: the game lays the bed along the player's look.
    const yaw = Math.atan2(-(spot.head.x - spot.foot.x), -(spot.head.z - spot.foot.z));
    await bot.look(yaw, -0.6, true).catch(() => undefined);
    try {
      const r = await place(quiet(ctx), bed, spot.foot);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError) || error.code !== "cannot_place") throw error;
      last = error.message;
    }
  }
  // 14w, the owner's word ("then he should simply have cleared a block, or dug himself down a little, and placed the
  // crafting table and the bed there"): none free, the room made (placeRoom.ts: the two cells and the two over them cleared beside
  // the feet, else a short hole first), and the bed set down there.
  if (bedRoomKnobs.dig) {
    try {
      const room = await clearRoomFor(quiet(ctx), bed, true, refused);
      if (made) made.words = room.words;
      const [foot, head] = room.cells;
      await bot.look(Math.atan2(-(head.x - foot.x), -(head.z - foot.z)), -0.6, true).catch(() => undefined);
      const r = await place(quiet(ctx), bed, foot);
      return new Vec3(r.placed.position.x, r.placed.position.y, r.placed.position.z);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      last = error.message;
    }
  }
  throw new ActionError("cannot_place", `no spot beside the bot for the bed (two cells on the ground in a row, free, nothing over them)${last ? `: ${last}` : ""}`);
}

/**
 * The night slept away (the routine's reaction): the bed taken (carried, crafted, or the one left standing
 * near), set down, slept in (bed.ts sleep: the respawn point set), then taken up again or left standing
 * (BED_CARRY, the world spawn's distance).
 */
export async function sleepTheNight(ctx: ActionContext, call: BedCall): Promise<string> {
  underway.add(ctx.bot);
  try {
    return await sleepTheNightUnderWay(ctx, call);
  } finally {
    underway.delete(ctx.bot);
  }
}

async function sleepTheNightUnderWay(ctx: ActionContext, call: BedCall): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const parts: string[] = [];
  const t0 = bot.time.timeOfDay;
  let at: Vec3 | null = null;
  let ours = false;
  let bed: string | null = null;
  try {
    if (call.use === "standing") {
      at = standingBed(bot);
      if (!at) throw new ActionError("not_found", "the bed left standing is gone");
      bed = bot.blockAt(at)?.name ?? null;
      parts.push(`back to the bed left standing at ${fmt(at)}`);
    } else {
      let inventory = countInventory(bot.inventory.slots);
      bed = bedCarried(inventory);
      if (!bed) {
        const makings = bedMakings(inventory, tableNear(bot));
        if (!makings) throw new ActionError("missing_item", "no bed and no makings of one any more");
        parts.push(await craftBed(ctx, makings));
        inventory = countInventory(bot.inventory.slots);
        bed = bedCarried(inventory);
        if (!bed) throw new ActionError("failed", `the ${makings.bed} crafted is not in the inventory`);
      }
      // A monster that came meanwhile: the game would refuse; the reflexes first.
      if (monstersNear(bot) > 0) throw new ActionError("cannot_sleep", "a monster came near before the bed was down");
      const made = { words: "" };
      at = await setDown(ctx, bed, made);
      ours = true;
      tellNight(bot, { bed: "down", at: { x: at.x, y: at.y, z: at.z } });
      parts.push(`the ${bed} set down at ${fmt(at)}${made.words ? ` (no spot free: ${made.words})` : ""}`);
    }
    const slept = await sleepInBed(ctx, at);
    const skipped = slept.nightSkipped;
    tellNight(bot, { bed: "slept", from: t0, to: slept.time, skipped });
    parts.push(skipped ? `slept from time ${t0} to ${slept.time}: the night skipped, the respawn point at the bed` : `lay down, but the night was not skipped (another player awake?), time ${slept.time}`);
    if (!skipped) book.quietUntil = Date.now() + NOT_SKIPPED_MS;
    book.refusals = 0;
  } catch (error) {
    if (ctx.signal.aborted) {
      if (bot.isSleeping) await bot.wake().catch(() => undefined);
    }
    book.quietUntil = Date.now() + Math.min(AGAIN_MAX_MS, AGAIN_MS * 2 ** book.refusals);
    book.refusals += 1;
    const why = error instanceof Error ? error.message : String(error);
    tellNight(bot, { bed: "refused", why: why.slice(0, 200) });
    // Our bed set down for nothing: taken up again (not when the reaction was stopped: the flight first).
    if (ours && at && !ctx.signal.aborted) {
      const back = await digBack(ctx, at, bed ?? "white_bed").catch(() => null);
      parts.push(back?.ok ? "the bed taken up again" : `the bed left at ${fmt(at)}`);
      if (!back?.ok) book.standing = { at: { x: at.x, y: at.y, z: at.z }, dimension: normalizeDimension(bot.game?.dimension) };
    } else if (ours && at) {
      book.standing = { at: { x: at.x, y: at.y, z: at.z }, dimension: normalizeDimension(bot.game?.dimension) };
    }
    return `${parts.length ? `${parts.join("; ")}; ` : ""}no sleep: ${why}`;
  }
  // The morning: the bed carried on, or left standing as the respawn point.
  const carry = bedCarry();
  const world = (bot as unknown as { spawnPoint?: Vec3 }).spawnPoint;
  const worldOff = world ? Math.round(Math.hypot(world.x - at.x, world.z - at.z)) : null;
  const takeUp = carry === "always" || (carry === "auto" && worldOff !== null && worldOff <= WORLD_SPAWN_NEAR);
  const dimension = normalizeDimension(bot.game?.dimension);
  if (takeUp) {
    const back = await digBack(ctx, at, bed ?? "white_bed").catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      return null;
    });
    if (back?.ok) {
      // No bed, no spawn point: the game respawns the player at the world spawn now.
      setSpawnPoint(bot, null);
      book.standing = null;
      tellNight(bot, { bed: "taken_up", worldSpawn: worldOff });
      parts.push(`the bed taken up and carried on (the respawn point is the world spawn again${worldOff !== null ? `, ${worldOff} blocks away` : ""})`);
    } else {
      book.standing = { at: { x: at.x, y: at.y, z: at.z }, dimension };
      parts.push(`the bed not taken up${back ? ` (${back.words})` : ""}: it stands at ${fmt(at)}, the respawn point`);
    }
  } else {
    book.standing = { at: { x: at.x, y: at.y, z: at.z }, dimension };
    // Remembered as a placed bed (memory's places), as one the model sets down is.
    if (call.use !== "standing") ctx.report?.({ type: "placed", block: bed ?? "white_bed", position: { x: at.x, y: at.y, z: at.z }, dimension });
    tellNight(bot, { bed: "left_standing", worldSpawn: worldOff });
    parts.push(`the bed left standing at ${fmt(at)} as the respawn point${worldOff !== null ? ` (taken up, the next respawn would be at the world spawn, ${worldOff} blocks away)` : ""}; the body sleeps in it again when near at night`);
  }
  return parts.join("; ");
}

/** For the idle routine (src/brain/idle.ts): whether the body may sleep tonight where it is (a bed or its makings, in the overworld). */
export function canSleepTonight(bot: Bot): boolean {
  if (bedMode() === "off" || !bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return false;
  // 6p (nt4's after-run): while the sleep is under way the makings are gone and the bed is down; before this the idle
  // routine took that for "no bed" and dug in, the dig-in waiting out the sleep and digging in the morning after it.
  if (underway.has(bot)) return true;
  const inventory = countInventory(bot.inventory.slots);
  return bedCarried(inventory) !== null || standingBed(bot) !== null || bedMakings(inventory, false) !== null || (bedMakings(inventory, true) !== null && tableNear(bot));
}
