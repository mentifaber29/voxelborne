// Round 7q, the death of z1t-s2 (2026-11-22, the line de4fbd6): night from about 50.5 min at the surface by a pillager
// outpost, an iron chestplate, leggings and boots, a shield, a stone sword. From 51.7 to 53.9 eight flights (`flee`
// 30, 29, 24, 22, 22, 19, 35, 31 blocks, 2 to 5 legs each, "no hostile within 14 any more"), and after each the
// zombies, a skeleton, a spider and the outpost's pillagers came again within seconds; the model's next program walked
// back (a goTo toward its smoker) or attacked. At 53.93 the group's flight at health 4 with three shooters in sight;
// shot dead at 54.1. The flights did what they are for, a few seconds' room each time; the surface there was simply
// no place to be that night.
//
// The owner's night rule (6p, 2026-11-21): no walling in and waiting at night; the work goes on, below ground by
// preference. So: LOOP_FLIGHTS flights within LOOP_MS at night at the surface (the mobs back after each) mean the
// surface is not workable tonight. Then the body goes below, as a player does: the flight first when one is near
// (respawnNight.ts's leads: a zombie within 9 follows the bot down an open hole), then a shaft SHAFT_DEPTH down under
// the feet where the ground allows (no cave, water or sand in it or beside it), a carried block over the head (the
// cells round the bot's cell sealed), so that nothing walks or shoots down to it; and the model told in the reaction's
// words to mine on from there until day (a stair of four steps was the first try: the zombies came down it after the
// bot, the server test's first run). Nothing holds the bot there: the next program
// has it (no "dig in and wait"). Not 7j's low dig-in (respawnNight.ts, off until the owner's word): that is a hole at
// low health in place of a flight; this is the way below after the flights did not do.
// 14w (the owner's word of 2026-11-30, dayUp.ts): below at night only the gear is made again: the words name what the gear
// lacks and how it is made, and say up by day or once the gear is whole with the food (no long walk or tunnel below); the
// way below is noted for the stronghold search's legs (dayUp.ts noteWentBelow). A bed that can be had comes first.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { place } from "./blocks";
import { nightAtSurface } from "./caution";
import { SEAL_BLOCKS } from "./caveSeal";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { runGoal, stopNavigation } from "./nav";
import { pillar } from "./pillar";
import { ActionError } from "./errors";
import { nearbyEntities } from "./observe";
import { faceToPlaceOn } from "./sealBehind";
import { awayBar, awayMobsOf, awayWords, type AwayMob } from "./fleeAway";
import { DAY_FROM, dayUpKnobs, gearHaveOf, gearMissing, noteWentBelow, secondsToDay, stayWords } from "./dayUp";

/** This many flights within LOOP_MS at night at the surface: the surface is not workable tonight. */
export const LOOP_FLIGHTS = 3;
export const LOOP_MS = 180_000;
/** A hostile this near: the fight or the flight first (the tick's own reflexes), not the shaft. */
export const AT_HAND = 3;
/** After a way below that did not get there (no ground, a hazard), not again before this. */
export const AGAIN_MS = 30_000;
/** The reaction's time: the flight's 12 s, the shaft, the roof. */
export const GO_BELOW_MS = 60_000;
/** The flights counted. */
export const FLIGHTS: ReadonlySet<string> = new Set(["flee", "flee_group"]);
/** The cells a seal fills at most (a plain shaft takes one, a stair's bottom two; more is a cave beside it). */
export const MAX_SEAL_CELLS = 4;

interface Book {
  /** Epoch ms of the flights at night at the surface. */
  flights: number[];
  quietUntil: number;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { flights: [], quietUntil: 0 }));
  return book;
}

/** Counts the flights that start at night at the surface (install once, with the body). */
export function watchNightFlights(bot: Bot): void {
  const book = bookOf(bot) as Book & { watching?: boolean };
  if (book.watching) return;
  book.watching = true;
  bot.on("reaction_start" as never, ((data: { name?: string }) => {
    try {
      if (!data?.name || !FLIGHTS.has(data.name) || !bot.entity || !nightAtSurface(bot)) return;
      const now = Date.now();
      book.flights = book.flights.filter((t) => now - t <= LOOP_MS);
      book.flights.push(now);
    } catch {
      // the count's trouble only
    }
  }) as never);
}

/** For the tests: the flights noted by hand (epoch ms), or forgotten with []. */
export function noteNightFlights(bot: Bot, times: number[]): void {
  const book = bookOf(bot);
  book.flights = [...times];
  book.quietUntil = 0;
}

export function nightFlights(bot: Bot, now = Date.now()): number[] {
  return bookOf(bot).flights.filter((t) => now - t <= LOOP_MS);
}

export interface GoBelowState {
  /** Night at the surface of the overworld (caution.ts). */
  night: boolean;
  /** Sealed in already. */
  sealed: boolean;
  /** Epoch ms of the flights at night at the surface. */
  flights: readonly number[];
  now: number;
  quietUntil: number;
  /** A pickaxe carried (the shaft goes through stone). */
  pickaxe: boolean;
  hostiles: ReadonlyArray<{ name: string; distance: number }>;
}

/** Whether the bot goes below now, and why (pure, for the tests). */
export function judgeGoBelow(s: GoBelowState): string | null {
  if (!s.night || s.sealed || s.now < s.quietUntil || !s.pickaxe) return null;
  const recent = s.flights.filter((t) => s.now - t <= LOOP_MS && t <= s.now);
  if (recent.length < LOOP_FLIGHTS) return null;
  if (s.hostiles.some((e) => e.distance <= AT_HAND)) return null;
  const minutes = Math.max(0.1, Math.round(((s.now - Math.min(...recent)) / 60_000) * 10) / 10);
  return `${recent.length} flights in ${minutes} min at night at the surface, the mobs back after each: the surface is no place to work tonight; a shaft down, a block over the head, and the night's work below`;
}

/** The tick's question: the way below now, or null. */
export function goBelowWanted(bot: Bot, night: boolean, sealed: boolean, hostiles: ReadonlyArray<{ name: string; distance: number }>, now = Date.now()): string | null {
  if (!night) return null;
  const book = bookOf(bot);
  return judgeGoBelow({ night, sealed, flights: book.flights, now, quietUntil: book.quietUntil, pickaxe: bot.inventory.items().some((i) => i.name.endsWith("_pickaxe")), hostiles });
}

type Lookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;

/** What a seal's block may go into. */
const FILLABLE = new Set(["air", "cave_air", "void_air", "short_grass", "grass", "tall_grass", "fern", "large_fern", "dead_bush", "vine", "glow_lichen", "snow", "leaf_litter", "short_dry_grass", "tall_dry_grass", "bush"]);

/**
 * The cells that join the bot's cell to anything else (pure, for the tests): the feet's and the head's four sides and
 * the cell over the head, those open, feet first (a block at the head's side rests on the one under it). A plain
 * shaft's bottom has one, over the head; a stair's bottom step two, over the head and the head's side toward the step
 * above. Null when one of them cannot be filled (water, lava, not loaded) or more than MAX_SEAL_CELLS are open (a cave).
 */
export function sealCells(lookup: Lookup, feet: Vec3Like): Vec3Like[] | null {
  const out: Vec3Like[] = [];
  const sides: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const cells: Vec3Like[] = [...[0, 1].flatMap((dy) => sides.map(([dx, dz]) => ({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz }))), { x: feet.x, y: feet.y + 2, z: feet.z }];
  for (const c of cells) {
    const b = lookup(c.x, c.y, c.z);
    if (!b) return null;
    if (b.boundingBox === "block") continue;
    if (!FILLABLE.has(b.name)) return null;
    out.push(c);
  }
  return out.length > MAX_SEAL_CELLS ? null : out;
}

/** Onto the middle of the cell the bot stands in, sneaking (no step off an edge), as caveSeal.ts's ontoMiddle. 14w: placeRoom.ts's short hole too. */
export async function toMiddle(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  const p = bot.entity.position;
  const tx = Math.floor(p.x) + 0.5;
  const tz = Math.floor(p.z) + 0.5;
  const off = (): number => Math.hypot(bot.entity.position.x - tx, bot.entity.position.z - tz);
  if (off() < 0.15) return;
  stopNavigation(bot);
  await bot.look(Math.atan2(-(tx - p.x), -(tz - p.z)), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, () => off() < 0.15, 1500, 10);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  await waitFor(ctx, () => bot.entity.onGround, 500, 25);
}

function lookupOf(bot: Bot): Lookup {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

function sealBlock(bot: Bot): { name: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const i of bot.inventory.items()) if (SEAL_BLOCKS.includes(i.name)) counts.set(i.name, (counts.get(i.name) ?? 0) + i.count);
  const [name, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  return name ? { name, count: count ?? 0 } : null;
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/** Below the feet the shaft goes this deep: the head two under the ground's top, one block over it. */
export const SHAFT_DEPTH = 3;
/** A shaft's column within this across. */
export const SHAFT_NEAR = 2;
/** A narrow mob (a zombie, a skeleton) this near follows the bot down an open shaft, a spider this near bites it through the digs (respawnNight.ts's leads). */
export const LEAD_NARROW = 9;
export const LEAD_SPIDER = 6;
const CLIMBERS = new Set(["spider", "cave_spider"]);
/** What may not be dug for the shaft. */
const NO_DIG = /^(bedrock|obsidian|crying_obsidian|reinforced_deepslate|barrier|end_portal_frame|spawner|chest|trapped_chest|barrel|furnace|blast_furnace|smoker)$/;
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel)$/;
const LIQUID = /^(water|lava|bubble_column)$/;

/**
 * The columns a shaft may go down (pure, for the tests), nearest first: a cell within SHAFT_NEAR across, a block up or
 * down, that the bot stands in; SHAFT_DEPTH blocks under it that can be dug (no bedrock, no liquid, nothing that falls),
 * walls of solid blocks round each (no cave or water beside it), and a solid floor under them (no cave under it).
 */
export function shaftSpots(lookup: Lookup, feet: Vec3Like): Vec3Like[] {
  const out: Array<Vec3Like & { d: number }> = [];
  for (let dx = -SHAFT_NEAR; dx <= SHAFT_NEAR; dx++) {
    for (let dz = -SHAFT_NEAR; dz <= SHAFT_NEAR; dz++) {
      for (const dy of [0, -1, 1]) {
        const x = feet.x + dx;
        const y = feet.y + dy;
        const z = feet.z + dz;
        if (!shaftColumn(lookup, x, y, z)) continue;
        out.push({ x, y, z, d: Math.hypot(dx, dz) + Math.abs(dy) * 0.5 });
        break;
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).map(({ x, y, z }) => ({ x, y, z }));
}

/**
 * Whether a shaft goes down from the cell (x, y, z) the bot would stand in (pure, shaftSpots' test of one column): the cell and
 * the head's open, SHAFT_DEPTH blocks under it that can be dug (no bedrock, no liquid, nothing that falls), walls of solid
 * blocks round each (no cave or water beside it), and a solid floor under them.
 */
export function shaftColumn(lookup: Lookup, x: number, y: number, z: number): boolean {
  const open = (cx: number, cy: number, cz: number): boolean => {
    const b = lookup(cx, cy, cz);
    return !!b && b.boundingBox === "empty" && !LIQUID.test(b.name);
  };
  const wall = (cx: number, cy: number, cz: number): boolean => {
    const b = lookup(cx, cy, cz);
    return !!b && b.boundingBox === "block" && !LIQUID.test(b.name) && !FALLS.test(b.name);
  };
  if (!open(x, y, z) || !open(x, y + 1, z)) return false;
  for (let k = 1; k <= SHAFT_DEPTH; k++) {
    const b = lookup(x, y - k, z);
    if (!b || b.boundingBox !== "block" || LIQUID.test(b.name) || FALLS.test(b.name) || NO_DIG.test(b.name)) return false;
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!wall(x + sx, y - k, z + sz)) return false;
  }
  return wall(x, y - SHAFT_DEPTH - 1, z);
}

/**
 * 17b2 (docs/phases/17b2.md), the owner's word of 2026-12-02 ("when it is night and he wants to dig down but under him is only
 * ice or water, he should go onto the land, yes"): z17e-s6's go_below at 0.5 health on a frozen sea (ice one block over six and
 * more of water) found "no ground within 2 to dig 3 down" and left the bot on the ice; the shore was about 18 blocks west. With
 * no shaft within SHAFT_NEAR, the nearest cell it can walk to (dry, the flight's reachable cells) with a shaft under it, within
 * LAND_NEAR: walked there, and the shaft dug there. `land` false: the line's words.
 */
export const goBelowKnobs = { land: true, away: true, handOver: true };
/** 17b2: the farthest the way below walks to its ground (blocks across). */
export const LAND_NEAR = 32;

// Round 24a (docs/phases/24a.md), z24f (main 0fa94fb2, 2026-12-08, the first night at the surface, a leather helmet, no shield):
// - `away`: go_below's second start (958.7 s, health 8.6) stood on a beach (sand under it down to 61: no shaft within 2), the
//   zombie 11.8 east, a skeleton 12.6 east, a creeper 20 south-west. 17b2's walk took the nearest ground to dig, (430, 64, 83),
//   6 steps east, toward the two: there the zombie was at hand, an arrow on the way (8.6 to 5.6), and the end "one at hand
//   still". The owner's word on every flight (22e, fleeAway.ts): never toward the danger. So the walk's search keeps to the
//   cells none of which leads toward a known hostile (fleeAway.ts awayBar as reachableCells' pass), and the ground it walks to
//   lies out of the leads the way below itself keeps (LEAD_NARROW, a climber LEAD_SPIDER, `unled` kinds none: one that near
//   follows the bot down the open shaft). On the beach's fixture (24a-z24f-shore): (417, 64, 89), 13 steps west, the zombie
//   18.4 from it. No such ground: not walked, said so (the reflexes' flights then). Off: the line's walk.
// - `handOver`: the way below that ends with one at hand leaves it to the reflexes at once (reflexes.ts, its choreCutNow: no
//   quiet half second). z24f's end at 960.3 s, at 5.6 health, the zombie at hand: its blow at 960.7 in the quiet half second
//   (5.6 to 1.4), flee_group only at 960.9. The end's words say what follows ("the reflexes first"), not "fought first"
//   (at low health the reflexes flee). Off: the line's quiet and words.

/** 24a: the known hostile whose lead the cell (the feet's block) lies in, else null (pure): within LEAD_NARROW, a climber within LEAD_SPIDER, an `unled` kind never. */
export function leadAt(cell: Vec3Like, mobs: ReadonlyArray<AwayMob>, unled?: ReadonlySet<string>): AwayMob | null {
  for (const m of mobs) {
    if (unled?.has(m.name)) continue;
    const d = Math.hypot(m.x - (cell.x + 0.5), m.y - cell.y, m.z - (cell.z + 0.5));
    if (d <= (CLIMBERS.has(m.name) ? LEAD_SPIDER : LEAD_NARROW)) return m;
  }
  return null;
}

/**
 * 24a (`away`, pure): the ground the way below walks to with known hostiles about (`mobs`, fleeAway.ts awayMobsOf) from the bot at
 * `from`: of the cells `reach` gives (the flight's reachableCells, dry) with the pass that bars every cell toward one of them
 * (fleeAway.ts awayBar), nearest by steps first, the first with a shaft under it (shaftColumn) and in no one's lead (leadAt).
 * With no mob: 17b2's (landShaftSpot over every cell).
 */
export function landShaftSpotAway(lookup: Lookup, from: Vec3Like, mobs: ReadonlyArray<AwayMob>, reach: (pass?: (x: number, y: number, z: number) => boolean) => ReadonlyArray<Vec3Like & { steps: number }>, unled?: ReadonlySet<string>): (Vec3Like & { steps: number }) | null {
  if (mobs.length === 0) return landShaftSpot(lookup, reach());
  const bar = awayBar(from, mobs);
  const cells = [...reach((x, y, z) => !bar(x, y, z))].sort((a, b) => a.steps - b.steps);
  for (const c of cells) if (shaftColumn(lookup, c.x, c.y, c.z) && !leadAt(c, mobs, unled)) return c;
  return null;
}

/** 24a (`handOver`): the way below's end with one at hand, in its words. */
export function atHandWords(): string {
  return goBelowKnobs.handOver ? "one at hand still: the reflexes first (away from it at low health, else the fight), then below" : "one at hand still: fought first, then below";
}

/** 24a (`handOver`, pure on the words): whether the way below ended with one at hand, for the reflexes to take it at once. */
export function handsOver(text: string): boolean {
  return goBelowKnobs.handOver && text.endsWith(atHandWords());
}

/**
 * 17b2: of the cells the bot can walk to (`cells`, nearest by its steps first: the flight's reachableCells), the first with a shaft
 * under it (shaftColumn), or null (pure).
 */
export function landShaftSpot(lookup: Lookup, cells: ReadonlyArray<Vec3Like & { steps: number }>): (Vec3Like & { steps: number }) | null {
  const sorted = [...cells].sort((a, b) => a.steps - b.steps);
  for (const c of sorted) if (shaftColumn(lookup, c.x, c.y, c.z)) return c;
  return null;
}

/**
 * The way below (see the file's head): the flight first with a narrow mob within LEAD_NARROW or a spider within
 * LEAD_SPIDER (`flee`, the reflexes' open flight); then a shaft SHAFT_DEPTH down where the ground allows (shaftSpots),
 * a carried block over the head (the cells round the bot's cell sealed). Says what it did and what the model is to
 * do; throws only aborted (the rest is said). The server test's first run had a stair of four steps (digDown): the
 * zombies came down it after the bot one at a time within its 12 s, and the bot died in it; a shaft is three digs and a
 * block.
 */
export async function goBelow(ctx: ActionContext, options: { flee: (ctx: ActionContext) => Promise<string>; unled?: ReadonlySet<string>; cause?: string }): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const flights = nightFlights(bot).length;
  const parts: string[] = [];
  const near = (within: number) => nearbyEntities(bot, { kind: "hostile", maxDistance: within });
  // 8i: `unled`: kinds that do not follow down a shaft and need no flight first (a witch stands off at 10 and throws:
  // the shaft takes the bot out of its sight in its first two digs).
  const tooNear = (): boolean => near(LEAD_NARROW).some((e) => !options.unled?.has(e.name) && (!CLIMBERS.has(e.name) || e.distance <= LEAD_SPIDER));
  if (tooNear()) parts.push(`first the flight: ${await options.flee(ctx)}`);
  throwIfAborted(ctx);
  const said = (text: string): string => `${parts.length ? `${parts.join("; ")}; ` : ""}${text}`;
  if (near(AT_HAND).length > 0) return said(atHandWords());
  const lookup = lookupOf(bot);
  const feet0 = bot.entity.position.floored();
  const spots = shaftSpots(lookup, { x: feet0.x, y: feet0.y, z: feet0.z });
  // 17b2 (goBelowKnobs.land): none here (ice or water under it), the nearest ground it can walk to and dig at, walked to first.
  let walked = "";
  if (spots.length === 0 && goBelowKnobs.land) {
    const { reachableCells } = await import("./reflexes");
    const from = { x: feet0.x, y: feet0.y, z: feet0.z };
    const reach = (pass?: (x: number, y: number, z: number) => boolean) => reachableCells(lookup, from, 4000, LAND_NEAR, pass ? { dry: true, pass } : { dry: true });
    // 24a (goBelowKnobs.away): never toward a known hostile, the ground out of their leads.
    const mobs = goBelowKnobs.away ? awayMobsOf(bot) : [];
    const under = goBelowKnobs.away ? "(water, a cave or sand under it)" : "(ice or water)";
    const land = mobs.length > 0 ? landShaftSpotAway(lookup, bot.entity.position, mobs, reach, options.unled) : landShaftSpot(lookup, reach());
    if (!land && mobs.length > 0) {
      const toward = landShaftSpot(lookup, reach());
      if (toward) {
        book.quietUntil = Date.now() + AGAIN_MS;
        return said(`no ground to dig under it here ${under}; the nearest, at ${fmt(toward)}, lies toward them or near them (${awayWords(bot.entity.position, mobs)}): not walked; away from them on foot, below where the ground allows`);
      }
    }
    if (land) {
      try {
        await runGoal(ctx, new goals.GoalBlock(land.x, land.y, land.z), Math.max(8000, land.steps * 500), `to the nearest ground to dig at ${fmt(land)}`);
        walked = `no ground to dig under it here ${under}, walked ${land.steps} to the nearest${mobs.length > 0 ? " away from them" : ""} at ${fmt(land)}`;
      } catch (error) {
        if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
        book.quietUntil = Date.now() + AGAIN_MS;
        return said(`no ground within ${SHAFT_NEAR} to dig ${SHAFT_DEPTH} down (water, a cave or sand under it); the walk to the nearest at ${fmt(land)} failed (${error instanceof Error ? error.message.slice(0, 120) : String(error)}): away from them on foot, below where the ground allows`);
      }
      throwIfAborted(ctx);
      if (near(AT_HAND).length > 0) return said(`${walked}; ${atHandWords()}`);
      const here = bot.entity.position.floored();
      spots.push(...shaftSpots(lookup, { x: here.x, y: here.y, z: here.z }));
    }
  }
  if (spots.length === 0) {
    book.quietUntil = Date.now() + AGAIN_MS;
    return said(`${walked ? `${walked}, but no shaft there` : `no ground within ${SHAFT_NEAR} to dig ${SHAFT_DEPTH} down (water, a cave or sand under it)`}: away from them on foot, below where the ground allows`);
  }
  if (walked) parts.push(walked);
  const spot = spots[0];
  try {
    if (feet0.x !== spot.x || feet0.z !== spot.z || feet0.y !== spot.y) await runGoal(ctx, new goals.GoalBlock(spot.x, spot.y, spot.z), 5000, `to the shaft's column at ${fmt(spot)}`);
    // Onto the cell's middle first: off it, the box rests on the block beside the dug one and does not drop (the server
    // test's third run: "dug under the feet, but did not drop", twice).
    await toMiddle(ctx);
    await pillar(ctx, -SHAFT_DEPTH);
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    book.quietUntil = Date.now() + AGAIN_MS;
    return said(`no shaft down at ${fmt(spot)} (${error instanceof Error ? error.message.slice(0, 160) : String(error)})`);
  }
  const feet = bot.entity.position.floored();
  const down = spot.y - feet.y;
  const shaft = `dug ${down} down at ${fmt(spot)} to ${fmt(feet)}`;
  // A mob that came down after the bot is not roofed in with it: the reflexes fight it.
  const inside = near(2).find((e) => Math.floor(e.position.x) === feet.x && Math.floor(e.position.z) === feet.z);
  if (inside) return said(`${shaft}, but a ${inside.name} came down after it: fought there, then the roof`);
  // The seal: over the head, and any side open (a plain shaft has the one cell over the head).
  const sealed = await sealOverHead(ctx, lookup);
  const done = SEALED.test(sealed);
  if (done) book.flights = [];
  else book.quietUntil = Date.now() + AGAIN_MS;
  const cause = options.cause ?? `${flights} flights, the mobs back each time`;
  // 14w, the owner's word (dayUp.ts): below at night only the gear made again; up by day, or once it is whole with the food.
  const missing = gearMissing(gearHaveOf(bot));
  if (done) noteWentBelow(bot, missing.length === 0);
  const tonight = (): string =>
    missing.length > 0
      ? `below ground now. The night at the surface here does not let you work (${cause}): ${stayWords(bot, `below at night only the gear is made again (it lacks ${missing.join(", ")})`, missing)}`
      : `below ground now. The night at the surface here does not let you work (${cause}), even with the gear whole: stay below until day (the time from ${DAY_FROM}, in about ${secondsToDay(bot.time?.timeOfDay ?? 6000)} s), mining here for what the kit still wants (mc.stripMine({ want })); no long walk or tunnel below; by day up to the surface: mc.findStronghold's legs climb up first themselves`;
  const work = done
    ? dayUpKnobs.night
      ? tonight()
      : `below ground now. The night at the surface here does not let you work (${cause}): mine on from here until day (mc.stripMine({ want }) for the ore you need, mc.digDown deeper); go up only by day (the time from 23000)`
    : "the surface at night is not workable here: get below ground (mc.digDown) and work there until day";
  return said(`${shaft}, ${sealed}; ${work}`);
}

/**
 * 24a (pure): whether the shaft goes one deeper under the bot's feet: the block under them can be dug (no bedrock, no liquid,
 * nothing that falls), solid walls round it, a solid floor under it (shaftColumn's test of one level). creeper.ts's meeting in a
 * pit whose roof has no face in sight (the head at the ground's top: the shaft's last dig not done) digs it first.
 */
export function shaftGoesOn(lookup: Lookup, feet: Vec3Like): boolean {
  const wall = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && b.boundingBox === "block" && !LIQUID.test(b.name) && !FALLS.test(b.name);
  };
  const b = lookup(feet.x, feet.y - 1, feet.z);
  if (!b || b.boundingBox !== "block" || LIQUID.test(b.name) || FALLS.test(b.name) || NO_DIG.test(b.name)) return false;
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!wall(feet.x + sx, feet.y - 1, feet.z + sz)) return false;
  return wall(feet.x, feet.y - 2, feet.z);
}

/** 24a: whether the seal round the bot's cell can be put up from where it stands (pure but for the faces in sight): every open cell fillable, each with a face to place against in sight. */
export function sealReady(bot: Bot, lookup: Lookup = lookupOf(bot)): boolean {
  const feet = sealFeet(bot.entity.position);
  const cells = sealCells(lookup, feet);
  return !!cells && cells.every((c) => faceToPlaceOn(bot, c));
}

/** 24a: down the shaft one more (creeper.ts's pit with no roof to be had where it stands): pillar's dig under the feet. */
export async function digOneDown(ctx: ActionContext): Promise<void> {
  await pillar(ctx, -1);
}

/** sealOverHead's words when the bot is sealed in. */
export const SEALED = / over the head: out of their reach/;

// Round lid1 (docs/phases/lid1.md), tobyclara1 run 12 (2026-12-11, 278 min, the overworld at night, 14 eyes, Weakness and a
// stone sword): go_below dug its shaft 3 down at (589, 72, -52) and came to stand on mud at (589, 68, -52) (the recording's
// blocks: mud at 67 and 68, air over it). Mud is 14/16 high (soul sand, farmland and a path block are short too): the feet
// stood at 68.875 and `position.floored()` named the mud's own cell, 68, as the feet's. The roof went to 68 + 2 = 70, where
// the head was (the body 68.875 to 70.675): "not sealed ((589, 70, -52) is where the bot's own body is)". The shaft stayed
// open, a zombie, a husk and a zombie came down it one after the other, and the bot died at its bottom 21 s later. The cells
// are now read from the head down: the roof goes over the head's cell, the sides beside the two cells under the roof
// (`sealFeet`); on a full block nothing changes (feet at 69.0: the head's cell 70, the roof at 71 as before). Off
// (LID1=off): the floored feet, the line.
/** lid1: the roof over the head's cell (on). Off: over the floored feet's second cell, the line. */
export const lidKnobs = { head: process.env.LID1 !== "off" };
/** The standing body's height (a player's box). */
const BODY_HIGH = 1.8;

/**
 * lid1: the cell sealCells works from for a body whose feet are at `p` (pure, for the tests): the one under the head's cell,
 * so that the roof (its +2) is the first cell over the head. On a full block that is the feet's floored cell; on a short
 * block (mud, soul sand: 14/16; a path, farmland: 15/16; a slab: 8/16) the floored feet are the block's own cell, one lower.
 */
export function sealFeet(p: Vec3Like, head = lidKnobs.head): Vec3Like {
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  if (!head) return { x, y: Math.floor(p.y), z };
  return { x, y: Math.floor(p.y + BODY_HIGH - 1e-4) - 1, z };
}

/**
 * The seal round the bot's cell where it stands (goBelow's roof, moved here unchanged in 24a): the open cells (sealCells: a
 * plain shaft's bottom has the one over the head) filled with a carried plain block where a face is in sight. Its words
 * (SEALED when sealed). 24a: the creeper's meeting at a pit's bottom puts it up too (creeper.ts creeperKnobs.pit).
 */
export async function sealOverHead(ctx: ActionContext, lookup: Lookup = lookupOf(ctx.bot)): Promise<string> {
  const { bot } = ctx;
  // lid1: from the head down (sealFeet), not the floored feet: on mud those are the mud's own cell and the roof the head's.
  const feet = sealFeet(bot.entity.position);
  const cells = sealCells(lookup, feet);
  const block = sealBlock(bot);
  if (!cells) return "not sealed: a cave or water beside the shaft's bottom";
  if (!block || block.count < cells.length) return `not sealed: ${cells.length} blocks wanted, ${block ? `${block.count} ${block.name}` : "no plain blocks"} carried`;
  let put = 0;
  let why = "";
  for (const c of cells) {
    throwIfAborted(ctx);
    if (lookup(c.x, c.y, c.z)?.boundingBox === "block") continue;
    if (!faceToPlaceOn(bot, c)) {
      why = `no face to place against in sight at ${fmt(c)}`;
      continue;
    }
    try {
      await place(ctx, block.name, c);
      put += 1;
    } catch (error) {
      if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
      why = error instanceof Error ? error.message.slice(0, 120) : String(error);
    }
  }
  const left = sealCells(lookup, feet);
  return left && left.length === 0 ? `${put} ${block.name} over the head: out of their reach and sight` : `${put} ${block.name} put in, not sealed (${why || "a cell still open"})`;
}
