// Round 15k: the ancient cities of the deep dark, kept clear of with a margin. The owner, 2026-12-01 (translated):
// "and build in no-go zones for ancient cities he does not know yet. He sets off shriekers and will be killed at once; ancient
// cities should not be entered, with a margin." The third exception to his rule of no barred areas, after the outposts
// (outpost.ts, 7q) and the bastions with the fortresses once all the rods are carried (bastion.ts, 14e and 14l).
// The case, z15i-s11 (the line 20e3637f, server 11, 257.8 min; docs/phases/15k.md): mc.findStronghold walked the deep dark beside
// the stronghold of (-14011..-13907, -54..-8, -2584..-2438) at y -41, past a sculk shrieker at (-13951, -41, -2539) 1.4 off at
// 256.92 min; a warden was heard at 257.07, met the bot 3.4 off at 257.75, the defend reflex took it on, one hit 20 to 8.5, dead
// at (-13944, -41, -2541). The world copy read offline: no ancient city there. The nearest, of (-13724..-13507, -52..-22,
// -2669..-2450), lay 220 blocks east, never seen (the bot came no further east than x -13916); the warden came from the deep
// dark's own shriekers: 34 within 250 of the death, every one can_summon (the world's generation's; a catalyst's are not).
// So this zone would not have saved z15i-s11; the owner's word stands for the cities all the same, and the deep dark without a
// city is the record's proposal (its stronghold lay in it: five shriekers inside the stronghold's box), behind its own knob
// (ancientCityKnobs.deepDark: small flat zones round the shriekers seen that can summon; the server test's arm "deep").
//
// In vanilla an ancient city's sculk sensors hear a player's steps within 8, its shriekers shriek at a sensor within 8 of them
// (16 from the player) or at a step on them, and the fourth warning calls a warden within 5 of the shrieker; the warden hears
// within 16, follows its target 24 and strikes through walls with its sonic boom within 15 across and 20 up; it hit z15i-s11's
// bot for 11.5 through iron on easy. A player who knows a city keeps out of it.
//
// So the body notes, in the overworld below CITY_LOOK_BELOW, what a player knows a city by:
//  - its blocks in sight (CITY_BLOCKS, at or below CITY_SEEN_BELOW, not one the bot placed): the deepslate bricks and tiles,
//    their cracked, stairs, slab and wall forms, the polished and chiseled deepslate, and the reinforced deepslate of its centre.
//    No other structure of the overworld is built of them: in z15i-s11's world the deep dark round the death (sculk, shriekers,
//    sensors, catalysts, the ores), the trial chambers of (-14191..-14077, -2783..-2696) (tuff bricks, copper, polished tuff) and
//    the stronghold (stone bricks) hold none of them, the city's generated sliver of its west edge 444 of them (the record's
//    census). Cobbled deepslate (any digging drops it), gray wool, soul lanterns and candles are left out: not only a city's, or few;
//  - and as signs, which make no zone alone (the deep dark has them without a city), a sculk shrieker and a warden in sight.
// An area with CITY_BLOCKS_SEEN of the city's blocks, a reinforced deepslate, or one of them with a shrieker or a warden seen
// in it is an ancient city's zone: a circle round the middle of its blocks seen, CITY_RADIUS (148) across at the least, or
// CITY_MARGIN beyond the farthest of them; from below up to CITY_ABOVE over the highest of its blocks seen (the city's top at
// -22 at the least): a walk over it at the surface is no walk into it. Why 148: a city's pieces lie within CITY_REACH (116, the
// jigsaw's reach) of its centre, so the middle of anything seen of it does too, and a circle of 116 round that middle holds the
// centre from whatever side the city was seen; CITY_MARGIN (32) beyond it: a shrieker's 16 through a sensor and the warden's
// hearing 16. The server test's first fix (a circle of 64 round what was seen, 32 past its farthest block) let the model's walk
// through: the city came in sight as a wall north of the bot at its south-west edge, its centre 85 from that wall's middle,
// outside the circle, and from inside a walk to a place outside counts as out; the warden came (docs/phases/15k.md).
// Then, as a bastion's (bastion.ts, whose machinery its users share):
//  - the model is told once in plain words (an "ancient_city" event);
//  - mc.goTo into it is refused with the reason (api.ts), and from inside it any goal in it (out of it first: the middle seen is
//    no city's centre, nearer or further from it says nothing), unless the model says it means to go there ({city: true});
//  - the body's paths cost more inside it while the bot is outside, and deeper in while the bot is inside it;
//  - mc.exploreCave's stands (caves.ts), mc.findStronghold's stands, doors and tunnels (strongholdSearch.ts) and mc.stripMine's
//    tunnel (stripMine.ts) keep out of it, from inside it out; the hunt's and gatherFood's hooks too;
//  - the flights pick their refuges outside it (reflexes.ts), from inside it further out.
// The knob ancientCityKnobs.zone (off: the line; the sightings still noted, for the server test's footprint).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import type { BastionZone } from "./bastion";
import { warnedZones } from "./deepDark";
import { sectionsThatMayHold } from "./findBlocks";
import { inSightOnly, perceptionOf } from "./perception";
import { placedAt } from "./placed";
import { cachedVisibleSurface, entityInSight, eyePosition, viewDistance, visibleSurfaceOf } from "./sight";
import { cityOpen } from "./taskMode";

/**
 * 15k: the ancient city zones at all (off: the line; what is seen is still noted, cityFootprint); `deepDark`: the record's
 * proposal for the deep dark without a city, off (the server test's arm "deep"): a zone of DEEP_RADIUS across and DEEP_HEIGHT
 * up and down round the sculk shriekers seen that can summon a warden (the world's own: can_summon), none in a city's zone.
 */
export const ancientCityKnobs = { zone: true, deepDark: false };

/**
 * mode1 (taskMode.ts): the zone holds for this bot: the knob on, and its task not one of the deep dark's mode (a task that
 * is to go into an ancient city: the zone bars nothing in it and is not told; what is seen is noted all the same).
 */
export function cityZoneOn(bot: Bot): boolean {
  return ancientCityKnobs.zone && !cityOpen(bot);
}

/** An ancient city's own blocks: no other structure of the overworld is built of them (the record's census of z15i-s11's world). */
export const CITY_BLOCKS: ReadonlySet<string> = new Set([
  "reinforced_deepslate",
  "deepslate_bricks",
  "cracked_deepslate_bricks",
  "deepslate_brick_stairs",
  "deepslate_brick_slab",
  "deepslate_brick_wall",
  "deepslate_tiles",
  "cracked_deepslate_tiles",
  "deepslate_tile_stairs",
  "deepslate_tile_slab",
  "deepslate_tile_wall",
  "polished_deepslate",
  "polished_deepslate_stairs",
  "polished_deepslate_slab",
  "polished_deepslate_wall",
  "chiseled_deepslate"
]);
/** Of them only a city's centre has it (and nothing else in the game: no player makes it). */
export const CITY_ONLY = "reinforced_deepslate";
/** The signs: a sculk shrieker (block) and a warden (entity). No zone alone: the deep dark has them without a city. */
export const SHRIEKER = "sculk_shrieker";
export const WARDEN = "warden";
/** Only what is seen at or below this counts (a city lies at y -52 to -22; a player's deepslate house at the surface is none). */
export const CITY_SEEN_BELOW = 0;
/** The deep dark's zone (ancientCityKnobs.deepDark): a shrieker's own reach (a sensor's 8 and its 8) across, a sensor's 8 up and down; shriekers this near are one zone. */
export const DEEP_RADIUS = 16;
export const DEEP_HEIGHT = 8;
export const DEEP_SAME = 16;
/** The look runs while the bot's feet are below this (from higher no city is in sight through the rock). */
export const CITY_LOOK_BELOW = 40;
/** This many of a city's blocks in one area make a zone (as a bastion's: a stray one placed by someone is none). */
export const CITY_BLOCKS_SEEN = 4;
/** What was seen this near an area's middle is of that area (two cities' centres lie 128 or more apart: 8 chunks' separation). */
export const CITY_SAME_AREA = 128;
/** Beyond the city: a shrieker's 16 (a sensor's 8 and the shrieker's 8) and the warden's hearing 16. */
export const CITY_MARGIN = 32;
/** A city's pieces lie within this of its centre (the ancient_city jigsaw's max_distance_from_center; z15i-s11's city 217 by 219). */
export const CITY_REACH = 116;
/** The zone's radius at the least: CITY_REACH round the middle of what was seen holds the city's centre, and the margin. */
export const CITY_RADIUS = CITY_REACH + CITY_MARGIN;
/** The zone reaches this far over the highest of its blocks seen (the warden's sonic boom 20 up, and 4), and over CITY_TOP at the least. */
export const CITY_ABOVE = 24;
export const CITY_TOP = -22;
/** Wardens looked for this often within this; the blocks this often at the least (longer when a look costs more: 50 times its time). */
export const CITY_LOOK_MS = 1000;
export const WARDENS_WITHIN = 48;
export const CITY_BLOCK_LOOK_MS = 4000;
/** The blocks' look's rays (bastion.ts's), its reach the view's. */
export const CITY_LOOK_RAYS = 6000;
/** The most blocks and signs kept (a city shows thousands): beyond it a new one only where none is kept within 4. */
export const MAX_CITY_BLOCKS = 4096;
export const MAX_CITY_SIGNS = 512;

/** A city's block or a sign seen: where, what, when first (a warden: its entity id). */
export interface CitySign {
  x: number;
  y: number;
  z: number;
  what: string;
  at?: number;
  id?: number;
  /** A shrieker's can_summon (the world's own shriekers; a catalyst's cannot call a warden). */
  summon?: boolean;
}

type P = { x: number; y?: number; z: number };

const flat = (a: P, b: P): number => Math.hypot(a.x - b.x, a.z - b.z);

// ---- pure: the zones from what was seen ----------------------------------------------------------------------

interface Area {
  blocks: CitySign[];
  signs: CitySign[];
  sx: number;
  sz: number;
}

/**
 * The ancient city zones (pure, for the tests): the city's blocks seen as areas of CITY_SAME_AREA round their middles, the
 * signs (shriekers, wardens) each with the area whose middle is nearest within CITY_SAME_AREA (they move no middle: the deep
 * dark round a city has its own). An area is a zone with CITY_BLOCKS_SEEN of its blocks, a reinforced deepslate, or one of
 * its blocks and a sign. Its middle the mean of its blocks; its radius CITY_RADIUS, or CITY_MARGIN beyond the farthest of
 * them; its top CITY_ABOVE over the highest of them (over CITY_TOP at the least).
 */
export function cityZonesOf(blocks: readonly CitySign[], signs: readonly CitySign[] = [], now = Date.now()): BastionZone[] {
  const areas: Area[] = [];
  const nearest = (p: P): Area | null => {
    let best: Area | null = null;
    let bestD = Infinity;
    for (const a of areas) {
      const d = Math.hypot(a.sx / a.blocks.length - p.x, a.sz / a.blocks.length - p.z);
      if (d <= CITY_SAME_AREA && d < bestD) {
        best = a;
        bestD = d;
      }
    }
    return best;
  };
  for (const b of [...blocks].sort((a, c) => (a.at ?? now) - (c.at ?? now))) {
    let area = nearest(b);
    if (!area) areas.push((area = { blocks: [], signs: [], sx: 0, sz: 0 }));
    area.blocks.push(b);
    area.sx += b.x;
    area.sz += b.z;
  }
  for (const s of signs) nearest(s)?.signs.push(s);
  const out: BastionZone[] = [];
  for (const a of areas) {
    const reinforced = a.blocks.some((b) => b.what === CITY_ONLY);
    if (!reinforced && a.blocks.length < CITY_BLOCKS_SEEN && a.signs.length === 0) continue;
    const mx = a.sx / a.blocks.length;
    const mz = a.sz / a.blocks.length;
    let far = 0;
    let high = CITY_TOP;
    for (const b of a.blocks) {
      far = Math.max(far, Math.hypot(b.x - mx, b.z - mz));
      high = Math.max(high, b.y);
    }
    const wardens = new Set(a.signs.filter((s) => s.what === WARDEN).map((s) => s.id ?? `${s.x},${s.y},${s.z}`));
    const times = [...a.blocks, ...a.signs].map((s) => s.at ?? now);
    out.push({
      kind: "city",
      x: Math.round(mx),
      z: Math.round(mz),
      radius: Math.round(Math.max(CITY_RADIUS, far + CITY_MARGIN)),
      top: high + CITY_ABOVE,
      brutes: 0,
      blocks: a.blocks.length,
      gilded: reinforced,
      shriekers: a.signs.filter((s) => s.what === SHRIEKER).length,
      wardens: wardens.size,
      since: Math.min(now, ...times)
    });
  }
  return out;
}

/**
 * 15k, the record's proposal (ancientCityKnobs.deepDark): the deep dark's zones (pure): the shriekers seen that can summon, not
 * in a city's zone (`cities`), in groups of those within DEEP_SAME of one of the group; a zone DEEP_RADIUS beyond the farthest
 * of a group's from its middle, from DEEP_HEIGHT under its lowest to DEEP_HEIGHT over its highest.
 */
export function deepZonesOf(signs: readonly CitySign[], cities: readonly BastionZone[] = [], now = Date.now()): BastionZone[] {
  const free = signs.filter((s) => s.what === SHRIEKER && s.summon === true && !cities.some((c) => Math.hypot(s.x - c.x, s.z - c.z) <= c.radius && s.y <= (c.top ?? Infinity)));
  const groups: CitySign[][] = [];
  for (const s of free) {
    const near = groups.filter((g) => g.some((o) => Math.hypot(o.x - s.x, o.y - s.y, o.z - s.z) <= DEEP_SAME));
    const merged = near.flat();
    for (const g of near) groups.splice(groups.indexOf(g), 1);
    groups.push([...merged, s]);
  }
  return groups.map((g) => {
    const mx = g.reduce((a, s) => a + s.x + 0.5, 0) / g.length;
    const mz = g.reduce((a, s) => a + s.z + 0.5, 0) / g.length;
    const far = Math.max(0, ...g.map((s) => Math.hypot(s.x + 0.5 - mx, s.z + 0.5 - mz)));
    return {
      kind: "city" as const,
      deep: true,
      x: Math.round(mx),
      z: Math.round(mz),
      radius: Math.round(far + DEEP_RADIUS),
      top: Math.max(...g.map((s) => s.y)) + DEEP_HEIGHT,
      bottom: Math.min(...g.map((s) => s.y)) - DEEP_HEIGHT,
      brutes: 0,
      blocks: 0,
      gilded: false,
      shriekers: g.length,
      wardens: 0,
      since: Math.min(now, ...g.map((s) => s.at ?? now))
    };
  });
}

function seenText(zone: BastionZone): string {
  const parts = [`${zone.blocks} of its deepslate bricks and tiles seen${zone.gilded ? ", its centre's reinforced deepslate among them" : ""}`];
  if ((zone.shriekers ?? 0) > 0) parts.push(`${zone.shriekers} sculk shrieker${zone.shriekers === 1 ? "" : "s"}`);
  if ((zone.wardens ?? 0) > 0) parts.push(`${zone.wardens === 1 ? "a warden" : `${zone.wardens} wardens`} seen`);
  return parts.join("; ");
}

/** The words the model is told once. */
export function cityZoneText(zone: BastionZone): string {
  if (zone.deep) return `sculk shriekers of the deep dark about (${zone.x}, ${zone.z}) (${zone.shriekers} seen that can call a warden): at their fourth shriek a warden comes, which hits for 10 or more through iron and hears every step. The body keeps ${zone.radius} blocks clear of them from y ${zone.bottom} to ${zone.top} now: the cave, stronghold and strip mine searches and the flights keep out of it, from inside it out first, and mc.goTo into it is refused (pass {city: true} only if you mean to go in)`;
  return `an ancient city about (${zone.x}, ${zone.z}) (${seenText(zone)}): its sculk shriekers call a warden, which hits for 10 or more through iron and hears every step. The body keeps ${zone.radius} blocks clear of its middle below y ${zone.top} now: the cave, stronghold and strip mine searches and the flights keep out of it, from inside it out first, and mc.goTo into it is refused (pass {city: true} only if you mean to go in). Search elsewhere`;
}

/** The refusal's words. */
export function cityRefusal(zone: BastionZone, what: string, deeper = false): string {
  // 16f (deepDark.ts): a sculk shrieker's reach while its warnings are up.
  if (zone.warned) return `${what}: ${deeper ? "deeper " : ""}into the reach of the sculk shrieker at (${Math.floor(zone.x)}, ${Math.floor(zone.ball ?? 0)}, ${Math.floor(zone.z)}) (${zone.radius} blocks round it; warning ${zone.warned.level} of 4, about ${zone.warned.minutes} min until they die down): at the fourth a warden comes. ${deeper ? "Out of it first, then round it" : "Go elsewhere (a place outside it, or round it)"}, or pass {city: true} to mc.goTo if your target lies there and there is no other way`;
  if (zone.deep) return `${what}: ${deeper ? "deeper " : ""}by the sculk shriekers about (${zone.x}, ${zone.z}) (${zone.radius} blocks round them, y ${zone.bottom} to ${zone.top}; ${zone.shriekers} seen): at their fourth shriek a warden comes. ${deeper ? "Away from them first, then round them" : "Go elsewhere (a place outside it, or round it)"}, or pass {city: true} to mc.goTo if you mean to go in`;
  return `${what}: ${deeper ? "deeper " : ""}into the ancient city about (${zone.x}, ${zone.z}) (${zone.radius} blocks round it below y ${zone.top}; ${seenText(zone)}): its sculk shriekers call a warden. ${deeper ? "Out of it first (away from its middle), then round it" : "Go elsewhere (a place outside it, or round it)"}, or pass {city: true} to mc.goTo if you mean to go in`;
}

// ---- the bot's book -----------------------------------------------------------------------------------------

interface Book {
  blocks: Map<string, CitySign>;
  signs: Map<string, CitySign>;
  zones: BastionZone[];
  dirty: boolean;
  /** Middles of the zones told already. */
  told: Array<{ x: number; z: number }>;
  /** A walk the model meant into a city: the zones off until then. */
  allowUntil: number;
  watching?: boolean;
  /** The deep dark knob the zones were read with. */
  deep?: boolean;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { blocks: new Map(), signs: new Map(), zones: [], dirty: false, told: [], allowUntil: 0 }));
  return book;
}

function overworld(bot: Bot): boolean {
  return normalizeDimension(bot.game?.dimension) === "overworld";
}

function readZones(book: Book): BastionZone[] {
  if (book.dirty || book.deep !== ancientCityKnobs.deepDark) {
    const signs = [...book.signs.values()];
    const cities = cityZonesOf([...book.blocks.values()], signs);
    book.zones = ancientCityKnobs.deepDark ? [...cities, ...deepZonesOf(signs, cities)] : cities;
    book.dirty = false;
    book.deep = ancientCityKnobs.deepDark;
  }
  return book.zones;
}

/**
 * The ancient city zones known (in the overworld, the knob on): none while a walk the model meant into one runs. 16f: and the
 * sculk shriekers' reach while their warnings are up (deepDark.ts warnedZones, its own knob), lifted by such a walk too.
 */
export function cityZones(bot: Bot, now = Date.now()): BastionZone[] {
  const book = books.get(bot);
  if (!overworld(bot) || (book && now < book.allowUntil)) return [];
  const cities = cityZoneOn(bot) && book ? readZones(book) : [];
  const warned = warnedZones(bot, now);
  return warned.length === 0 ? cities : [...cities, ...warned];
}

/** 16f: the sculk shriekers seen that can summon (the deep dark's reach while its warnings are up, deepDark.ts). */
export function shriekersSeen(bot: Bot): Array<{ x: number; y: number; z: number }> {
  const book = books.get(bot);
  if (!book) return [];
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (const s of book.signs.values()) if (s.what === SHRIEKER && s.summon === true) out.push({ x: s.x, y: s.y, z: s.z });
  return out;
}

/** Every city zone of what was seen, the knob on or off (the server test's footprint, the line's too). */
export function cityFootprint(bot: Bot): BastionZone[] {
  const book = books.get(bot);
  return book ? readZones(book) : [];
}

/** What was noted (the server test, the trace): the city's blocks, the shriekers, the wardens. */
export function citySightings(bot: Bot): { blocks: number; shriekers: number; wardens: number } {
  const book = books.get(bot);
  if (!book) return { blocks: 0, shriekers: 0, wardens: 0 };
  const signs = [...book.signs.values()];
  return { blocks: book.blocks.size, shriekers: signs.filter((s) => s.what === SHRIEKER).length, wardens: signs.filter((s) => s.what === WARDEN).length };
}

/** A walk the model meant into a city ({city: true}): the city zones off while it runs. */
export async function withCityAllowed<T>(bot: Bot, work: () => Promise<T>, ms = 600_000): Promise<T> {
  const book = bookOf(bot);
  book.allowUntil = Date.now() + ms;
  try {
    return await work();
  } finally {
    book.allowUntil = 0;
  }
}

/** A city's block or a shrieker seen at `cell` (the watcher, the tests); true when new. The overworld, at or below CITY_SEEN_BELOW, not one the bot placed. */
export function noteCityBlock(bot: Bot, cell: { x: number; y: number; z: number }, name: string, now = Date.now(), summon?: boolean): boolean {
  if (!overworld(bot) || cell.y > CITY_SEEN_BELOW) return false;
  const isSign = name === SHRIEKER;
  if (!isSign && !CITY_BLOCKS.has(name)) return false;
  const book = bookOf(bot);
  const key = `${cell.x},${cell.y},${cell.z}`;
  const kept = isSign ? book.signs : book.blocks;
  if (kept.has(key)) return false;
  if (placedAt(bot, { x: cell.x, y: cell.y, z: cell.z } as Vec3)) return false;
  if (kept.size >= (isSign ? MAX_CITY_SIGNS : MAX_CITY_BLOCKS)) {
    // Full: a new one only where none is kept within 4 (the spread kept, not every brick of the wall).
    for (const s of kept.values()) if (Math.abs(s.x - cell.x) <= 4 && Math.abs(s.y - cell.y) <= 4 && Math.abs(s.z - cell.z) <= 4) return false;
  }
  kept.set(key, { x: cell.x, y: cell.y, z: cell.z, what: name, at: now, ...(isSign ? { summon: summon ?? canSummonAt(bot, cell) } : {}) });
  book.dirty = true;
  return true;
}

/** A shrieker's can_summon as the client holds its state (none known: false). */
function canSummonAt(bot: Bot, cell: { x: number; y: number; z: number }): boolean {
  try {
    const block = typeof bot.blockAt === "function" ? bot.blockAt(new Vec3(cell.x, cell.y, cell.z)) : null;
    const v = block?.name === SHRIEKER ? (block.getProperties?.() as Record<string, unknown> | undefined)?.can_summon : undefined;
    return v === true || v === "true";
  } catch {
    return false;
  }
}

/** A warden seen (the watcher, the tests): noted at its first sighting; true when new. */
export function noteWarden(bot: Bot, s: { id: number; x: number; y: number; z: number; at: number }): boolean {
  if (!overworld(bot)) return false;
  const book = bookOf(bot);
  const key = `w${s.id}`;
  if (book.signs.has(key)) return false;
  book.signs.set(key, { x: s.x, y: s.y, z: s.z, what: WARDEN, id: s.id, at: s.at });
  book.dirty = true;
  return true;
}

export function forgetCities(bot: Bot): void {
  const book = bookOf(bot);
  book.blocks.clear();
  book.signs.clear();
  book.zones = [];
  book.dirty = false;
  book.told.length = 0;
  book.allowUntil = 0;
}

/** The wardens in sight now (in the vanilla profile; all the client tracks within WARDENS_WITHIN in the open one), each noted at its first sighting. */
export function lookForWardens(bot: Bot, now = Date.now()): boolean {
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  const here = bot.entity.position;
  const book = bookOf(bot);
  let fresh = false;
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== WARDEN || !entity.position || book.signs.has(`w${entity.id}`)) continue;
    if (entity.position.distanceTo(here) > WARDENS_WITHIN) continue;
    if (sighted && !entityInSight(bot, entity, eye, WARDENS_WITHIN)) continue;
    fresh = noteWarden(bot, { id: entity.id, x: entity.position.x, y: entity.position.y, z: entity.position.z, at: now }) || fresh;
  }
  return fresh;
}

const wantedStates = new WeakMap<object, Set<number>>();

function statesOf(bot: Bot): Set<number> {
  const registry = bot.registry as unknown as object;
  let states = wantedStates.get(registry);
  if (!states) {
    states = new Set();
    for (const name of [...CITY_BLOCKS, SHRIEKER]) {
      const b = bot.registry.blocksByName[name] as unknown as { minStateId?: number; maxStateId?: number } | undefined;
      for (let id = b?.minStateId ?? 0; id <= (b?.maxStateId ?? -1); id++) states.add(id);
    }
    wantedStates.set(registry, states);
  }
  return states;
}

/**
 * A city's blocks and shriekers in sight now: in the vanilla profile the look round of the moment when one is kept (the
 * searches', sight.ts), else a look round of its own for these blocks alone (visibleSurfaceOf: rays only into the sections
 * whose palette holds one, nothing to pay where none is near); in the open profile the client's findBlocks through walls.
 * True when one was new.
 */
export function lookForCityBlocks(bot: Bot, now = Date.now()): boolean {
  const reach = viewDistance(bot);
  const names = bot.registry.blocksByStateId;
  const wanted = statesOf(bot);
  let fresh = false;
  if (inSightOnly(perceptionOf(bot))) {
    const kept = cachedVisibleSurface(bot, Math.min(reach, 96));
    const cells = kept ?? visibleSurfaceOf(bot, reach, { key: "15k-city", wanted: (id) => wanted.has(id), sections: (e, r) => sectionsThatMayHold(bot, (id) => wanted.has(id), e, r) }, CITY_LOOK_RAYS);
    for (const c of cells.values()) {
      if (!wanted.has(c.stateId)) continue;
      const name = names[c.stateId]?.name;
      if (name) fresh = noteCityBlock(bot, c, name, now) || fresh;
    }
    return fresh;
  }
  const ids = [...CITY_BLOCKS, SHRIEKER].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  for (const cell of bot.findBlocks({ matching: ids, maxDistance: Math.min(reach, 64), count: 256 }) as Vec3[]) {
    const name = bot.blockAt(cell)?.name;
    if (name) fresh = noteCityBlock(bot, cell, name, now) || fresh;
  }
  return fresh;
}

/** The new zones told once through `report` (the knob on); the trace gets "city_zone". */
function tellNew(bot: Bot, book: Book, report: (detail: string, zone: BastionZone) => void): void {
  for (const zone of readZones(book)) {
    if (book.told.some((t) => flat(t, zone) <= (zone.deep ? zone.radius : CITY_SAME_AREA))) continue;
    book.told.push({ x: zone.x, z: zone.z });
    report(cityZoneText(zone), zone);
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("city_zone", { ...zone });
    } catch {
      // the trace's trouble only
    }
  }
}

/**
 * Looks in the overworld below CITY_LOOK_BELOW: for wardens every CITY_LOOK_MS, for the blocks every CITY_BLOCK_LOOK_MS
 * (longer when a look costs more), and tells each new zone once through `report` (the knob on). Stops when the bot ends.
 */
export function watchCities(bot: Bot, report: (detail: string, zone: BastionZone) => void): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  let nextBlocks = 0;
  let stopped = false;
  const look = (): void => {
    try {
      const p = bot.entity?.position;
      if (!p || !overworld(bot) || p.y >= CITY_LOOK_BELOW) return;
      const now = Date.now();
      lookForWardens(bot, now);
      if (now >= nextBlocks) {
        lookForCityBlocks(bot, now);
        const cost = Date.now() - now;
        nextBlocks = Date.now() + Math.max(CITY_BLOCK_LOOK_MS, cost * 50);
      }
      if (cityZoneOn(bot) && (book.dirty || book.zones.length > book.told.length)) tellNew(bot, book, report);
    } catch {
      // a look that failed is no reason to stop looking
    }
  };
  const timer = setInterval(() => {
    if (!stopped) look();
  }, CITY_LOOK_MS);
  timer.unref?.();
  bot.once("end", () => {
    stopped = true;
    clearInterval(timer);
    book.watching = false;
  });
}
