// Air without doors (phase 4o2). Under a ceiling, in a flooded cave, with no door carried, the air
// reflex used to swim up into the ceiling or back along the pathfinder's trail at 6 of 20: in 5i's r1
// runs that drowned the bot four times ("no way up under the ceiling", "still under water"). What a
// player does there, by the air left:
// - back along its way to the last air, when that is within the air;
// - else an air pocket: one block dug out of the ceiling over the head (water does not flow up: the
//   cell stays air, the eyes go up into it), a nook of two dug into a wall and closed behind it, or
//   the shaft of three into the floor sealed over the head (the sea bed's dive, 4o); the water shut
//   in with no source runs off in about a second.
// And early: under a ceiling the reflex acts while the air still lasts for that way, the digs counted
// at the under-water speed (five times slower) with the tool carried, not at 6 of 20.
import type { Bot } from "mineflayer";
import { fatigueRefusal } from "./miningFatigue";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { watchedSwim } from "./shortAir";
import { eyesInWater, holdsWater } from "./breathing";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { equipUnlocked } from "./items";

type BlockAt = (p: Vec3) => Block | null;

/** Sprint-swimming under water, blocks a second (4o, A); the way back counts a third longer than the straight line. */
const SWIM = 3.8;
const WAY_BACK_FACTOR = 1.3;
/** The trail's last air is gone back to only this far. */
const BACK_WITHIN = 48;
/** What the estimate may be out by: the way is taken this much before the air would end. */
export const AIR_MARGIN_S = 2;
/** The full air: 15 s with the eyes in water. */
const FULL_AIR_S = 15;
/** After the seal: the water shut in runs off (4o, A: about a second), and the air comes back. */
const DRAIN_S = 1.5;
/** Placing a block, looking first. */
const PLACE_S = 0.4;
/** 5s: a swim to the nearest air this short comes before the pockets; a longer one after them. */
const SHORT_SWIM_S = 4;

const seconds = (oxygen: number): number => (Math.max(0, oxygen) * 15) / 20;

// The trail of air: where the eyes were last out of water.

interface AirPoint {
  x: number;
  y: number;
  z: number;
  t: number;
}

const trails = new WeakMap<Bot, AirPoint[]>();
const tracked = new WeakSet<Bot>();
const TRAIL_POINTS = 60;
const TRAIL_KEEP_MS = 180000;

/** Keeps the bot's trail of air (every 4 ticks, a point per block moved). Call once per bot. */
export function trackAir(bot: Bot): void {
  if (tracked.has(bot)) return;
  tracked.add(bot);
  const trail = airTrailOf(bot);
  let tick = 0;
  bot.on("physicsTick", () => {
    if (++tick % 4 !== 0 || !bot.entity || bot.health <= 0) return;
    if (eyesInWater(bot)) return;
    noteAir(trail, bot.entity.position, Date.now());
  });
  bot.on("respawn", () => {
    trail.length = 0;
  });
}

/** For the tests: a point of air at `p`. */
export function noteAir(trail: AirPoint[], p: Vec3Like, now: number): void {
  const last = trail[trail.length - 1];
  if (last && Math.hypot(last.x - p.x, last.y - p.y, last.z - p.z) < 1) {
    last.t = now;
    return;
  }
  trail.push({ x: p.x, y: p.y, z: p.z, t: now });
  while (trail.length > TRAIL_POINTS || (trail.length > 0 && now - trail[0].t > TRAIL_KEEP_MS)) trail.shift();
}

/** The bot's trail of air, newest last (kept by `trackAir`). */
export function airTrailOf(bot: Bot): AirPoint[] {
  let trail = trails.get(bot);
  if (!trail) {
    trail = [];
    trails.set(bot, trail);
  }
  return trail;
}

// The ways to air, and what each costs.

export type AirWay =
  | { kind: "back"; seconds: number; to: Vec3Like }
  | { kind: "rise"; seconds: number; under: Vec3 }
  | { kind: "ceiling"; seconds: number; dig: Vec3; tool: string | null }
  | { kind: "opening"; seconds: number; dig: Vec3; tool: string | null }
  | { kind: "wall"; seconds: number; dig: [Vec3, Vec3]; seal: [Vec3, Vec3]; tool: string | null; sealWith: string }
  | { kind: "floor"; seconds: number; dig: [Vec3, Vec3, Vec3]; tool: string | null; sealWith: string };

/** Blocks that fall: never dug where they or what is over them would come down on the bot. */
const FALLING = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone)$/;
/** Never dug for air: unbreakable, or too slow to matter, or a container of the world's. */
const NOT_FOR_AIR = /^(bedrock|barrier|obsidian|crying_obsidian|reinforced_deepslate|end_portal_frame|spawner|chest|trapped_chest|barrel|ancient_debris|.*_ore|budding_amethyst)$/;

/** A full block placed to shut water out (no falling one: it would come down on the bot). */
const SEAL_ITEM = /^(cobblestone|cobbled_deepslate|dirt|coarse_dirt|stone|deepslate|netherrack|end_stone|andesite|diorite|granite|tuff|calcite|sandstone|red_sandstone|blackstone|basalt|smooth_basalt|mud|packed_mud|clay|.*_planks|stone_bricks|.*_log|.*_wood)$/;
/** What a block dug with a fitting tool drops that seals: the block itself, or this. */
const DROPS_AS: Record<string, string> = { stone: "cobblestone", deepslate: "cobbled_deepslate", grass_block: "dirt", podzol: "dirt", mycelium: "dirt", dirt_path: "dirt", rooted_dirt: "dirt" };

function solid(b: Block | null): boolean {
  return !!b && b.boundingBox === "block" && !holdsWater(b);
}

function open(b: Block | null): boolean {
  return !!b && b.boundingBox === "empty" && !holdsWater(b) && b.name !== "lava";
}

function diggable(b: Block | null): boolean {
  return solid(b) && !FALLING.test(b!.name) && !NOT_FOR_AIR.test(b!.name) && b!.hardness !== null && b!.hardness >= 0;
}

/** 10s: a block that may be dug for air (a full block, none that falls, no unbreakable one, no ore or container). */
export function diggableForAir(b: Block | null): boolean {
  return diggable(b);
}

/** The carried tool that digs the block fastest, or null for the hand; and its seconds under water standing (five times dry). */
export function digUnderWater(bot: Bot, block: Block): { tool: string | null; seconds: number; harvests: boolean } {
  let best: { tool: string | null; ms: number; type: number | null } = { tool: null, ms: block.digTime(null, false, true, false, [], bot.entity.effects), type: null };
  for (const item of bot.inventory.items()) {
    if (!/_(pickaxe|shovel|axe)$/.test(item.name)) continue;
    const ms = block.digTime(item.type, false, true, false, [], bot.entity.effects);
    if (ms < best.ms) best = { tool: item.name, ms, type: item.type };
  }
  const harvests = typeof (block as Block & { canHarvest?: (t: number | null) => boolean }).canHarvest === "function" ? (block as Block & { canHarvest: (t: number | null) => boolean }).canHarvest(best.type) : true;
  return { tool: best.tool, seconds: best.ms / 1000, harvests };
}

/** 10s: the carried tool that digs the block fastest floating with the eyes in water (25 times the dry time), and its seconds. */
export function digFloating(bot: Bot, block: Block): { tool: string | null; seconds: number } {
  let best: { tool: string | null; ms: number } = { tool: null, ms: block.digTime(null, false, true, true, [], bot.entity.effects) };
  for (const item of bot.inventory.items()) {
    if (!/_(pickaxe|shovel|axe)$/.test(item.name)) continue;
    const ms = block.digTime(item.type, false, true, true, [], bot.entity.effects);
    if (ms < best.ms) best = { tool: item.name, ms };
  }
  return { tool: best.tool, seconds: best.ms / 1000 };
}

/**
 * 10s (pure): the block over the water column above the eyes (within 3 cells over them) whose dig opens that water to the
 * air: one that may be dug for air (diggableForAir), with air over it or water open to the air; null when the column is
 * open already, or its roof is no such block (a cave's roof two thick).
 */
export function openingOverHead(blockAt: BlockAt, feet: Vec3Like): Vec3 | null {
  const eye = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 1.62), Math.floor(feet.z));
  for (let dy = 0; dy <= 3; dy++) {
    const c = eye.offset(0, dy, 0);
    const b = blockAt(c);
    if (!b) return null;
    if (holdsWater(b) && b.boundingBox === "empty") continue;
    if (dy === 0 || !diggable(b)) return null;
    const over = blockAt(c.offset(0, 1, 0));
    if (!over) return null;
    if (open(over)) return c;
    if (!holdsWater(over) || over.boundingBox !== "empty") return null;
    // Water over it: open to the air within a few cells (the sea's top over a sheet of ice under it).
    for (let up = 2; up <= 4; up++) {
      const w = blockAt(c.offset(0, up, 0));
      if (!w) return null;
      if (open(w)) return c;
      if (!holdsWater(w) || w.boundingBox !== "empty") return null;
    }
    return null;
  }
  return null;
}

/**
 * 10s (pure): the opening over the water column above the eyes further up (within `up` cells): the first block over the
 * water there when its dig opens the water to the air (openingOverHead's rule, read from just under it); null when the
 * column is open, or its roof is no such block.
 */
export function openingAbove(blockAt: BlockAt, feet: Vec3Like, up = 10): Vec3 | null {
  const eye = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 1.62), Math.floor(feet.z));
  for (let dy = 0; dy <= up; dy++) {
    const b = blockAt(eye.offset(0, dy, 0));
    if (!b) return null;
    if (holdsWater(b) && b.boundingBox === "empty") continue;
    if (dy === 0) return null;
    return openingOverHead(blockAt, { x: feet.x, y: eye.y + dy - 1.8, z: feet.z });
  }
  return null;
}

/**
 * 10s: from under a ceiling with the air for it (after a door's breath): up the column to just under the block over it
 * that opens to the air (openingAbove), then that way (the "opening": dug floating, up into it). Its words, or null when
 * there is none, the air is short for it, or it gave no air.
 */
export async function openingFromBelow(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const at = openingAbove((p) => bot.blockAt(p), bot.entity.position);
  if (!at) return null;
  const middle = new Vec3(at.x + 0.5, 0, at.z + 0.5);
  try {
    bot.clearControlStates();
    bot.setControlState("jump", true);
    const deadline = Date.now() + 4000;
    let last = bot.entity.position.y;
    let still = 0;
    while (Date.now() < deadline && bot.entity.position.y + 1.8 < at.y - 0.05 && still < 6) {
      const p = bot.entity.position;
      const off = Math.hypot(middle.x - p.x, middle.z - p.z);
      if (off > 0.15) await bot.lookAt(new Vec3(middle.x, p.y + 1.62, middle.z), true);
      bot.setControlState("forward", off > 0.15);
      await sleep(ctx, 50);
      still = bot.entity.position.y - last < 0.01 ? still + 1 : 0;
      last = bot.entity.position.y;
    }
  } finally {
    bot.clearControlStates();
  }
  const way = pocketWays(bot).find((w) => w.kind === "opening");
  if (!way || way.seconds + AIR_MARGIN_S > airLeftSeconds(bot)) return null;
  return takeWay(ctx, way, async () => false);
}

/** What seals: a carried block, or the drop of the first block dug (with a tool that harvests it). */
function sealFrom(bot: Bot, dug: Block, harvests: boolean): string | null {
  const carried = bot.inventory.items().find((i) => SEAL_ITEM.test(i.name));
  if (carried) return carried.name;
  const drop = DROPS_AS[dug.name] ?? dug.name;
  return harvests && SEAL_ITEM.test(drop) ? drop : null;
}

/** The pocket's cells: the ways to air without a door from where the bot is, and their seconds. */
export function pocketWays(bot: Bot, blockAt: BlockAt = (p) => bot.blockAt(p)): AirWay[] {
  const ways: AirWay[] = [];
  const pos = bot.entity.position;
  const feet = pos.floored();
  const standing = bot.entity.onGround;
  // Not standing: a dig floating is 25 times slower; the floor within a block and a half is sunk to first (shift: 4.5 a second).
  let floorFeet: Vec3 | null = standing ? feet : null;
  if (!standing) {
    for (let dy = 0; dy >= -2; dy--) {
      const c = feet.offset(0, dy, 0);
      if (solid(blockAt(c.offset(0, -1, 0))) && pos.y - c.y <= 1.5 && holdsWater(blockAt(c))) {
        floorFeet = c;
        break;
      }
    }
  }
  const sink = floorFeet ? Math.max(0, pos.y - floorFeet.y) / 4.5 : 0;
  // A pocket there already (one dug before, by the bot or the program) over the head's cell, here or
  // a cell beside: up into it, no dig (4o2: a run drowned under the ceiling it had dug pockets in).
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = feet.offset(dx, 0, dz);
    if (holdsWater(blockAt(c)) && holdsWater(blockAt(c.offset(0, 1, 0))) && open(blockAt(c.offset(0, 2, 0))) && solid(blockAt(c.offset(0, 3, 0)))) {
      ways.push({ kind: "rise", seconds: 0.8 + Math.hypot(dx, dz) / 3.8, under: c });
      break;
    }
  }
  // The ceiling over the head: the first block above it within reach standing (the eyes 1.62 up).
  // 6i: also the block right over the head's height in a cell beside (dug from here, then up into it),
  // and a block with air over it (an air pocket there already, shut by that block: z1b A at 62.6 min,
  // the model's dirt set into a pocket's lowest cell, the only air in a flooded cave; water does not
  // rise into the dug cell either).
  const stand = floorFeet ?? feet;
  const pocketShut = (cell: Vec3): boolean => {
    const over = blockAt(cell.offset(0, 1, 0));
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => blockAt(cell.offset(dx, 0, dz)));
    // The pocket stays air only if no water reaches it: no water on its four sides or over it, nothing over it that falls in.
    return !!over && ((solid(over) && !FALLING.test(over.name)) || open(over)) && sides.every((s) => solid(s) || open(s));
  };
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const base = stand.offset(dx, 0, dz);
    const beside = dx !== 0 || dz !== 0;
    if (beside && (!holdsWater(blockAt(base)) || !holdsWater(blockAt(base.offset(0, 1, 0))))) continue;
    let found = false;
    for (let dy = 2; dy <= (beside ? 2 : 4); dy++) {
      const cell = base.offset(0, dy, 0);
      const b = blockAt(cell);
      if (!b) break;
      if (holdsWater(b) && b.boundingBox === "empty") continue;
      if (!diggable(b) || !pocketShut(cell)) break;
      if (!floorFeet) break;
      const d = digUnderWater(bot, b);
      // Up into it: the eyes from 1.62 over the feet to the cell, swimming up at 3.5 (and the step across to it).
      const rise = Math.max(0, cell.y + 0.3 - (stand.y + 1.62)) / 3.5;
      ways.push({ kind: "ceiling", seconds: sink + d.seconds + rise + 0.5 + (beside ? 0.5 : 0), dig: cell, tool: d.tool });
      found = true;
      break;
    }
    if (found) break;
  }
  // 10s: floating with no floor near (deep water under a sea's ice): the block over the water over the head dug from the
  // water when its dig opens that water to the air (ice turns to water, open to the air over it; the plain-nodoor drill:
  // with nothing dug, the bot pressed up under the ice 14 s and drowned). A dig floating with the eyes in water is 25
  // times the dry one: ice with an iron pickaxe 3.1 s, with a stone one 4.7 s; by hand 19 s (left out by the air).
  if (!floorFeet) {
    const opening = openingOverHead(blockAt, pos);
    const b = opening ? blockAt(opening) : null;
    if (opening && b) {
      const d = digFloating(bot, b);
      const rise = Math.max(0, opening.y + 0.95 - (pos.y + 1.62)) / 3.5;
      ways.push({ kind: "opening", seconds: d.seconds + rise + 0.5, dig: opening, tool: d.tool });
    }
  }
  if (floorFeet) {
    const f = floorFeet;
    // A nook of two into a wall beside the feet, closed behind the bot with two blocks.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const lo = f.offset(dx, 0, dz);
      const hi = lo.offset(0, 1, 0);
      const bLo = blockAt(lo);
      const bHi = blockAt(hi);
      if (!diggable(bLo) || !diggable(bHi)) continue;
      // Shut in on all sides but the way in: the three other sides of both cells, under and over it.
      const others = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ox, oz]) => !(ox === -dx && oz === -dz));
      const shut = others.every(([ox, oz]) => solid(blockAt(lo.offset(ox, 0, oz))) && solid(blockAt(hi.offset(ox, 0, oz)))) && solid(blockAt(lo.offset(0, -1, 0))) && solid(blockAt(hi.offset(0, 1, 0))) && !FALLING.test(blockAt(hi.offset(0, 1, 0))!.name);
      // The way in closed with two blocks: the floor under the feet' cell holds the first.
      if (!shut || !solid(blockAt(f.offset(0, -1, 0)))) continue;
      const a = digUnderWater(bot, bLo!);
      const b = digUnderWater(bot, bHi!);
      const sealWith = sealFrom(bot, bLo!, a.harvests);
      if (!sealWith) continue;
      ways.push({ kind: "wall", seconds: sink + a.seconds + b.seconds + 0.6 + 2 * PLACE_S + DRAIN_S, dig: [hi, lo], seal: [f, f.offset(0, 1, 0)], tool: a.tool, sealWith });
    }
    // The shaft of three into the floor, sealed over the head at the floor's top.
    const cells = [f.offset(0, -1, 0), f.offset(0, -2, 0), f.offset(0, -3, 0)] as [Vec3, Vec3, Vec3];
    const blocks = cells.map((c) => blockAt(c));
    const walls = cells.every((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => solid(blockAt(c.offset(dx, 0, dz)))));
    if (blocks.every(diggable) && solid(blockAt(f.offset(0, -4, 0))) && walls) {
      const digs = blocks.map((b) => digUnderWater(bot, b!));
      const sealWith = sealFrom(bot, blocks[0]!, digs[0].harvests);
      if (sealWith) ways.push({ kind: "floor", seconds: sink + digs.reduce((n, d) => n + d.seconds + 0.3, 0) + PLACE_S + DRAIN_S, dig: cells, tool: digs[0].tool, sealWith });
    }
  }
  // mon1 (monumentKnobs.fatigue, miningFatigue.ts): under the elders' Mining Fatigue no pocket that needs a dig is begun (the
  // dig estimates above count the effect already, 4o2: a stone takes minutes); the one already there (`rise`) stays.
  if (fatigueRefusal(bot, "an air pocket dug under water")) return ways.filter((w) => w.kind === "rise");
  return ways.sort((a, b) => a.seconds - b.seconds);
}

/** A ceiling pocket on the way is a stop for air when it is this quick (the swim goes up into it and on). */
export const POCKET_STOP_MAX_S = 4;

/**
 * The seconds of a ceiling pocket dug standing at `feet` (the cell the feet would be in, on the floor
 * there), with the tools carried; null where none can be dug (no ceiling within reach, water over
 * it, nothing to dig it with in time). Only the ceiling: a nook or a shaft seals the bot in, which a
 * stop on the way cannot use.
 */
export function pocketSecondsAt(blockAt: BlockAt, feet: Vec3, items: Array<{ name: string; type: number }>, effects: unknown = {}): number | null {
  const shell = { entity: { position: new Vec3(feet.x + 0.5, feet.y, feet.z + 0.5), onGround: true, effects }, inventory: { items: () => items } } as unknown as Bot;
  const ceiling = pocketWays(shell, blockAt).find((w) => w.kind === "ceiling");
  return ceiling && ceiling.seconds <= POCKET_STOP_MAX_S ? ceiling.seconds : null;
}

/** A breath from a ceiling pocket where the bot is (a stop on a planned swim): dug, the eyes up in it until the air is full. */
export async function pocketBreath(ctx: ActionContext): Promise<{ breathed: boolean; text: string }> {
  const ways = pocketWays(ctx.bot);
  const way = ways.find((w) => w.kind === "rise") ?? ways.find((w) => w.kind === "ceiling");
  if (!way) return { breathed: false, text: "no pocket in the ceiling here" };
  const out = await takeWay(ctx, way, async () => false);
  return out ? { breathed: true, text: out } : { breathed: false, text: "the pocket in the ceiling gave no air" };
}

/** Back to the trail's last air, if it is near enough: its seconds swimming. */
export function wayBack(bot: Bot): AirWay | null {
  const trail = airTrailOf(bot);
  const here = bot.entity.position;
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    const d = Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z);
    if (d < 1) continue;
    // A block set there since (5s: a crafting table over a flooded shaft, at the trail's last air): no air there now.
    // 6i: nor anywhere the body was there, feet to the top of the head: a pocket's lowest cell filled again
    // (z1b A at 62.6 min, the model's dirt; the round's drill, whose second rep the first rep's breath in the
    // pocket sent "back" under the dirt, and dead) leaves the air over it out of reach.
    if ([0, 1, 1.62, 1.79].some((dy) => solid(bot.blockAt(new Vec3(p.x, p.y + dy, p.z).floored())))) continue;
    if (d > BACK_WITHIN) return null;
    return { kind: "back", seconds: (d * WAY_BACK_FACTOR) / SWIM + 0.5, to: { x: p.x, y: p.y, z: p.z } };
  }
  return null;
}

/**
 * The ways to air without a door, the one to take first: back when it can be made in a full breath
 * (it ends the trouble, a pocket only puts it off), else the quickest pocket.
 */
export function airWays(bot: Bot): AirWay[] {
  const back = wayBack(bot);
  const pockets = pocketWays(bot);
  const ways = back && back.seconds + AIR_MARGIN_S <= FULL_AIR_S - 1 ? [back, ...pockets] : [...pockets, ...(back ? [back] : [])];
  return ways.filter((w) => w.seconds + AIR_MARGIN_S <= FULL_AIR_S);
}

const needCache = new WeakMap<Bot, { at: number; x: number; y: number; z: number; need: number | null }>();

/**
 * The air (in seconds) the first way to air needs, plus the margin; null when there is none that a
 * full breath would last. Kept for a quarter second (the reflex asks every tick).
 */
export function airNeeded(bot: Bot): number | null {
  const p = bot.entity.position;
  const cached = needCache.get(bot);
  const now = Date.now();
  if (cached && now - cached.at < 250 && Math.hypot(cached.x - p.x, cached.y - p.y, cached.z - p.z) < 0.5) return cached.need;
  const first = airWays(bot)[0];
  const need = first ? first.seconds + AIR_MARGIN_S : null;
  needCache.set(bot, { at: now, x: p.x, y: p.y, z: p.z, need });
  return need;
}

/** The air left, in seconds. */
export function airLeftSeconds(bot: Bot): number {
  return seconds(bot.oxygenLevel ?? 20);
}

// Taking a way.

/**
 * Air without a door, by the ways in order while the air lasts for them (2 s of hurt allowed after);
 * null when none worked, for the caller's swim up as before.
 */
export async function breatheWithoutDoor(ctx: ActionContext, swimBack: (to: Vec3Like) => Promise<boolean>): Promise<string | null> {
  const { bot } = ctx;
  const tried: string[] = [];
  const result = (out: string): string => (tried.length > 0 ? `${out} (not: ${tried.join("; ")})` : out);
  // 5s: the nearest air through the water by the swim's plan (swim.ts): round a block over the head
  // to the surface a step aside. A short one after the way back and before a pocket (it ends the
  // trouble, a pocket only puts it off); a longer one last, before the swim straight up.
  let swum = false;
  const swimToAir = async (limit: number, lastWay = false): Promise<string | null> => {
    // 8h: the last way, when nothing else gave air: the nearest air even past the air left, as far as the health lasts
    // through the drowning (z2f-s2's drill with no air on the trail: the air 4.3 s off at 6 of 20 was past the air left
    // less the margin when the look came, and the bot drowned where it was; 10 hurts of 2 were still to come).
    const max = lastWay ? Math.min(limit, airLeftSeconds(bot) + drowningSeconds(bot.health)) : Math.min(limit, airLeftSeconds(bot) + 2 - AIR_MARGIN_S);
    if (max <= 0) return null;
    const { swimToNearestAir } = await import("./swim");
    try {
      // 6w: watched; caught on the way it gives up there (shortAir.ts).
      const out = await watchedSwim(ctx, (max + 3) * 1000, (c) => swimToNearestAir(c, max));
      if (!out) tried.push(`the nearest air: none within ${max.toFixed(1)} s, or stuck on the way`);
      return out;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      tried.push(`the nearest air: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };
  for (const way of airWays(bot)) {
    throwIfAborted(ctx);
    if (way.kind !== "back" && !swum) {
      swum = true;
      const out = await swimToAir(SHORT_SWIM_S);
      if (out) return result(out);
    }
    if (way.seconds > airLeftSeconds(bot) + 2) {
      tried.push(`${way.kind}: ${way.seconds.toFixed(1)} s, the air ${bot.oxygenLevel}/20`);
      continue;
    }
    try {
      const out = await takeWay(ctx, way, swimBack);
      if (out) return result(out);
      tried.push(`${way.kind}: did not give air`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      tried.push(`${way.kind}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throwIfAborted(ctx);
  const out = await swimToAir(FULL_AIR_S, true);
  return out ? result(out) : null;
}

/** 8h: the health kept through a drowning taken to reach air (the last way): two hurts' worth. */
const KEPT_HEALTH = 4;

/** 8h: how long the drowning's hurts (2 a second once the air is out) take the health down to KEPT_HEALTH. */
export function drowningSeconds(health: number): number {
  return Math.max(0, (health - KEPT_HEALTH) / 2);
}

/** 8h: the water over the eyes' cell opens to air within 4 cells (a rise there reaches it), not a ceiling. */
export function airOverHead(bot: Bot, blockAt: BlockAt = (p) => bot.blockAt(p)): boolean {
  const eye = bot.entity.position.offset(0, 1.62, 0).floored();
  for (let dy = 0; dy <= 4; dy++) {
    const b = blockAt(eye.offset(0, dy, 0));
    if (!b) return false;
    if (holdsWater(b) && b.boundingBox === "empty") continue;
    return b.boundingBox === "empty";
  }
  return false;
}

/** 8a: the eyes back under water this long after the way's end: the air was not reached. */
const LOST_AIR_MS = 600;

/**
 * 8a: whether the air came back where a way to air ended (pure): 15 of 20 or more, or with the eyes out now at least
 * 3 more than at the way's start.
 */
export function airCameBack(before: number, now: number, eyesOut: boolean): boolean {
  return now >= 15 || (eyesOut && now >= before + 3);
}

/**
 * 8a: held where a way to air ended, the head out (jump held while the feet's cell holds water, as at the surface),
 * until the air is back to 15 (4 s at most) or the eyes have been under water again for LOST_AIR_MS; whether the air
 * came back (airCameBack).
 */
export async function heldForAir(ctx: ActionContext, before: number): Promise<boolean> {
  const { bot } = ctx;
  const until = Date.now() + 4000;
  let wetSince: number | null = null;
  try {
    while ((bot.oxygenLevel ?? 20) < 15 && Date.now() < until) {
      throwIfAborted(ctx);
      const wet = eyesInWater(bot);
      wetSince = wet ? (wetSince ?? Date.now()) : null;
      if (wetSince !== null && Date.now() - wetSince >= LOST_AIR_MS) break;
      bot.setControlState("jump", holdsWater(bot.blockAt(bot.entity.position.floored())));
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("jump", false);
  }
  return airCameBack(before, bot.oxygenLevel ?? 20, !eyesInWater(bot));
}

async function takeWay(ctx: ActionContext, way: AirWay, swimBack: (to: Vec3Like) => Promise<boolean>): Promise<string | null> {
  const { bot } = ctx;
  const from = bot.entity.position.clone();
  const airAtStart = bot.oxygenLevel ?? 0;
  const breathing = (): boolean => !eyesInWater(bot);
  switch (way.kind) {
    case "back": {
      const reached = await swimBack(way.to);
      // The last air was in a pocket of the ceiling: up into it there. Or at open water: up to its
      // surface (the swim's plan ends at the cell, the eyes may be a block under the surface).
      if (!breathing()) {
        const rise = pocketWays(bot).find((w) => w.kind === "rise");
        if (rise && rise.kind === "rise") await riseUnder(ctx, rise.under);
        else if (airOverHead(bot)) {
          // 6i: up with the box kept in its cell's middle (off it, the head is caught under a block beside). 8h: only
          // with air over the cell to rise into: z2f-s2's drills held jump 3 s under the stone over a cell of the way.
          const { riseCentred } = await import("./swim");
          await riseCentred(ctx, bot.entity.position.floored(), 3000);
        }
      }
      if (!reached && !breathing()) return null;
      if (!breathing()) return null;
      // 8a: the air must come back: before, the way said "to air" once the eyes were out for a moment, waited with
      // no key held, and the bot sank again (z2b-s3: nine reactions "swam 0 blocks back the way it came, to air" in
      // a sheet of falling water, the air never above 6, drowned). The head held out (jump while the feet are in
      // water); no air coming back is no way, and the next is tried.
      if (!(await heldForAir(ctx, airAtStart))) return null;
      return `no way up under the ceiling; swam ${Math.round(bot.entity.position.distanceTo(from))} blocks back the way it came, to air (${airAtStart} to ${bot.oxygenLevel}/20)`;
    }
    case "rise": {
      const before = bot.oxygenLevel ?? 0;
      if (!(await riseUnder(ctx, way.under))) return null;
      return `up into the air pocket over (${way.under.x}, ${way.under.y}, ${way.under.z}) in the ceiling: the air ${before} to ${bot.oxygenLevel}/20`;
    }
    case "ceiling": {
      await standOnFloor(ctx);
      await digCell(ctx, way.dig, way.tool);
      // Up into it, kept under it (a bot that swam there drifts on a block or two after its controls
      // are let go: 4o2's tunnel test).
      const before = bot.oxygenLevel ?? 0;
      if (!(await riseUnder(ctx, way.dig.offset(0, -2, 0)))) return null;
      return `dug an air pocket into the ceiling at (${way.dig.x}, ${way.dig.y}, ${way.dig.z}) (water does not rise into it); the air ${before} to ${bot.oxygenLevel}/20 with the eyes in it`;
    }
    case "opening": {
      // 10s: dug floating, jump held (pressed up under it: no sinking out of reach while the dig goes), then up into the
      // opened column, centred under it, and held there with the head out until the air is back.
      const was = bot.blockAt(way.dig)?.name ?? "block";
      const before = bot.oxygenLevel ?? 0;
      await digFloatingUp(ctx, way.dig, way.tool);
      const { riseCentred } = await import("./swim");
      if (!(await riseCentred(ctx, way.dig, 3000))) return null;
      if (!(await heldForAir(ctx, before))) return null;
      return `dug the ${was} over the head at (${way.dig.x}, ${way.dig.y}, ${way.dig.z}) from the water: the water under it open to the air; up into it, the air ${before} to ${bot.oxygenLevel}/20`;
    }
    case "wall": {
      await standOnFloor(ctx);
      for (const c of way.dig) await digCell(ctx, c, way.tool);
      // Into the nook.
      const nook = way.dig[1];
      await stepInto(ctx, nook);
      // Closed behind it: the feet's cell on the floor, then the head's on top of it.
      for (const c of way.seal) await placeInto(ctx, c, way.sealWith);
      await drained(ctx);
      const before = bot.oxygenLevel ?? 0;
      await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 5000, 100);
      return `dug a nook into the wall at (${nook.x}, ${nook.y}, ${nook.z}) and closed it behind it with ${way.sealWith}: the water in it ran off, the air ${before} to ${bot.oxygenLevel}/20 (dig out to go on)`;
    }
    case "floor": {
      await standOnFloor(ctx);
      for (const c of way.dig) {
        await digCell(ctx, c, way.tool);
        await waitFor(ctx, () => bot.entity.position.y < c.y + 0.2 && bot.entity.onGround, 3000, 50);
      }
      const over = way.dig[0];
      await placeInto(ctx, over, way.sealWith);
      await drained(ctx);
      const before = bot.oxygenLevel ?? 0;
      await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 5000, 100);
      return `dug 3 into the floor at (${over.x}, ${over.y + 1}, ${over.z}) and sealed it over the head with ${way.sealWith}: the water in it ran off, the air ${before} to ${bot.oxygenLevel}/20 (dig up to go on)`;
    }
  }
}

/** Up into the air two cells over `feet` (a pocket in the ceiling), jump held and kept under it, until the air is nearly full. */
async function riseUnder(ctx: ActionContext, feet: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const breathing = (): boolean => !eyesInWater(bot);
  const under = new Vec3(feet.x + 0.5, 0, feet.z + 0.5);
  try {
    bot.clearControlStates();
    bot.setControlState("jump", true);
    const deadline = Date.now() + 4000;
    while (!breathing() && Date.now() < deadline) {
      const p = bot.entity.position;
      const off = Math.hypot(under.x - p.x, under.z - p.z);
      if (off > 0.2) await bot.lookAt(new Vec3(under.x, p.y + 1.62, under.z), true);
      bot.setControlState("forward", off > 0.2);
      await sleep(ctx, 50);
    }
    bot.setControlState("forward", false);
    if (!breathing()) return false;
    await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 6000, 100);
    return true;
  } finally {
    bot.clearControlStates();
  }
}

/** Down onto the floor (shift), if not standing: a dig floating is 25 times slower. The drift of a swim let die first. */
async function standOnFloor(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  bot.clearControlStates();
  await waitFor(ctx, () => Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.03, 1000, 50);
  if (bot.entity.onGround) return;
  try {
    bot.setControlState("sneak", true);
    await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
  } finally {
    bot.clearControlStates();
  }
}

async function digCell(ctx: ActionContext, cell: Vec3, tool: string | null): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return;
  await ctx.hand.run(async () => {
    if (tool) await equipUnlocked(ctx, tool);
    bot.clearControlStates();
    await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name} for air` });
  });
}

/** 10s: the block over the head dug floating, jump held through the dig (pressed up under it). */
async function digFloatingUp(ctx: ActionContext, cell: Vec3, tool: string | null): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return;
  try {
    await ctx.hand.run(async () => {
      if (tool) await equipUnlocked(ctx, tool);
      bot.clearControlStates();
      bot.setControlState("jump", true);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name} over the head for air` });
    });
  } finally {
    bot.setControlState("jump", false);
  }
}

/** Into a cell beside the feet, at the floor: forward, looking at its middle. */
async function stepInto(ctx: ActionContext, cell: Vec3): Promise<void> {
  const { bot } = ctx;
  const middle = cell.offset(0.5, 0, 0.5);
  try {
    await bot.lookAt(new Vec3(middle.x, bot.entity.position.y + 1.62, middle.z), true);
    bot.setControlState("forward", true);
    await waitFor(ctx, () => Math.hypot(bot.entity.position.x - middle.x, bot.entity.position.z - middle.z) < 0.25, 2000, 50);
  } finally {
    bot.clearControlStates();
  }
  await sleep(ctx, 150);
}

/** A block into the cell, against the solid block under it or beside it. */
async function placeInto(ctx: ActionContext, cell: Vec3, name: string): Promise<void> {
  const { bot } = ctx;
  if (!(await waitFor(ctx, () => bot.inventory.items().some((i) => i.name === name), 2000, 50))) throw new Error(`no ${name} to close it with`);
  const faces: Array<[Vec3, Vec3]> = [
    [cell.offset(0, -1, 0), new Vec3(0, 1, 0)],
    [cell.offset(1, 0, 0), new Vec3(-1, 0, 0)],
    [cell.offset(-1, 0, 0), new Vec3(1, 0, 0)],
    [cell.offset(0, 0, 1), new Vec3(0, 0, -1)],
    [cell.offset(0, 0, -1), new Vec3(0, 0, 1)],
    [cell.offset(0, 1, 0), new Vec3(0, -1, 0)]
  ];
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, name);
    let last: unknown = null;
    for (const [at, face] of faces) {
      const against = bot.blockAt(at);
      if (!solid(against)) continue;
      try {
        await guarded(ctx, bot.placeBlock(against!, face), { timeoutMs: 3000, what: `closing with ${name}` });
        return;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        last = error;
      }
    }
    throw last instanceof Error ? last : new Error(`nothing to place ${name} against at (${cell.x}, ${cell.y}, ${cell.z})`);
  });
}

/** The water shut in has no source: it runs off; the feet's and the eyes' cells dry. */
async function drained(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  const dry = (dy: number): boolean => !holdsWater(bot.blockAt(bot.entity.position.offset(0, dy, 0).floored()));
  await waitFor(ctx, () => dry(0.1) && dry(1.62), 4000, 100);
}
