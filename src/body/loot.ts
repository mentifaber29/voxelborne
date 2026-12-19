// Things worth picking up that lie on the ground (5l, the user's note: the bot killed blazes well
// but gathered their rods only by chance or right after a kill of mc.attack's; once a reflex had
// fought, nothing was picked up). The body keeps every dropped item it sees that the task wants
// (`wantItems`, the goal's items) or that is always worth it (ALWAYS_WORTH), with when it first saw
// it; the observation names them (the model may go for them itself), and in a safe moment between
// programs the gather reflex walks to those near and recent enough, nearest first, and picks them
// up. Not at any cost (the user's bounds): GATHER_WAY blocks of walking at most, judged by the
// pathfinder's way, younger than GATHER_AGE, the way cheap (no digging or building to speak of) and
// the spot clear of mobs; the goal's own items get a little more of both.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Condition } from "../core/conditions";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { waitFor } from "./context";
import { runGoal } from "./nav";
import { nearbyEntities } from "./observe";
import { notSafeToTidy, whileSafe } from "./tidy";
import { ownArrowsInGround } from "./ownArrows";
import { makeRoom, roomForItem } from "./makeRoom";
import { breathClouds, clearOf, type BreathCloud } from "./breath";

/**
 * 6f, the owner's word: the bow and arrows for the End, and what they are made of: a skeleton's
 * arrows, bones and bow, a spider's string, a chicken's feathers and meat (raw or, killed burning,
 * cooked), the flint from gravel. 11k (the owner's word of 2026-11-26): the End needs no count of arrows any more; the
 * pickup of what lies near stays (a skeleton's drops, the bot's own arrows, the feathers for the arrows made on the way).
 */
export const BOW_ITEMS = ["arrow", "bow", "bone", "string", "feather", "chicken", "cooked_chicken", "flint"];

/** Always worth a few steps: what the way to the End needs and what is rare. */
export const ALWAYS_WORTH = new Set(["blaze_rod", "ender_pearl", "ender_eye", "diamond", "emerald", "netherite_scrap", "ancient_debris", "nether_star", "totem_of_undying", "ghast_tear", ...BOW_ITEMS]);
/** An item lies five minutes before the game removes it. */
export const DESPAWN_MS = 5 * 60_000;
/** Gathered only while younger than this (the goal's items, the rest). */
export const GATHER_AGE_MS = { goal: 4 * 60_000, worth: 3 * 60_000 };
/** At most this many blocks of walking by the pathfinder's way (the goal's items, the rest). */
export const GATHER_WAY = { goal: 32, worth: 24 };
/**
 * 7w, the owner's word (2026-11-22): a lost ore drop is not worth much; new ore is often quicker than single drops.
 * One the dig's pickup left (oreDrops.ts) is fetched only when it lies a short walk off: at most this many blocks of
 * way, and at most MINED_DOWN below the feet (a step or two down, no stair, no cave below). Else it is only said.
 */
export const MINED_WAY = 8;
export const MINED_DOWN = 3;
/** The way is cheap: its cost at most this times its length, plus a little (no digging or building to speak of). */
const CHEAP_WAY_FACTOR = 1.6;
const CHEAP_WAY_SLACK = 6;
/** No blaze or ghast this near the item, no other hostile this near. */
const ITEM_CLEAR_OF_SHOOTERS = 16;
const ITEM_CLEAR_OF = 8;
/** At most this many walks in one gathering. */
const GATHER_MAX = 8;
/** An item a walk did not get is not tried again for this long. */
const SKIP_MS = 60_000;
/**
 * 22d2 (docs/phases/22d2.md; 22d's open point 5): `clearOfClouds` (GATHER_CLEAR_OF_CLOUDS): an item lying where the bot would
 * stand in the dragon's breath or a fireball's cloud, or within a block of the radius the cloud will have in 15 s (breath.ts
 * clearOf, as the portal fight's waiting spot is chosen), is no gathering's goal while the cloud lasts (gatherPlan); it is
 * gathered once the cloud is gone (an item lies 5 minutes, a cloud 30 s). 22d's drill, z21a line run 1: at 399.3 s the gather
 * reflex walked to an item 2.8 from the middle of a fireball's cloud of radius 6.1 and at 447.1 s to one 4.6 from the middle of
 * a growing cloud of radius 3.5, and stepped down into the cloud each time on the way: a hurt of 4 each (the step: breath.ts
 * breathKnobs.stepDown). Off: the line's (the clouds not weighed).
 */
export const gatherKnobs = {
  clearOfClouds: (process.env.GATHER_CLEAR_OF_CLOUDS ?? "on").trim().toLowerCase() !== "off"
};

/** 22d2 (gatherKnobs.clearOfClouds): the clouds a gathering's goal keeps clear of; none with the knob off. */
function gatherClouds(bot: Bot): BreathCloud[] {
  return gatherKnobs.clearOfClouds ? breathClouds(bot) : [];
}

/** Items that appear this soon after a death, this near its spot, are what the bot dropped dying. */
const DEATH_DROP_MS = 5000;
const DEATH_DROP_RADIUS = 6;
/** An item that appears by the bot this soon after it threw something out is its own throw. */
const TOSS_MS = 1500;
/** Out of the client's sight (it stopped tracking the item) beyond this: remembered, not forgotten. */
const REMEMBER_BEYOND = 40;

export interface Loot {
  id: number;
  name: string;
  count: number;
  position: Vec3Like;
  dimension: string;
  /** When the body first saw it (ms). */
  seenAt: number;
  /** One of the task's own items. */
  goal: boolean;
  /** No longer tracked by the client (out of its range): the last known spot. */
  remembered?: boolean;
  /** 7w: an ore's drop the dig's pickup left: fetched only within MINED_WAY and MINED_DOWN. */
  mined?: boolean;
}

interface Book {
  /** When the bot last threw something out (give.ts's toss): what lands by it then is its own giving, not loot. */
  tossedAt: number;
  /** Items it threw out itself, and what it dropped dying: never gathered by the body. */
  tossed: Set<number>;
  /** Where and when it died last: the things it dropped there are the death watch's to judge (deathWatch.ts), not loot. */
  died: { at: Vec3; t: number } | null;
  firstSeen: Map<number, number>;
  remembered: Map<number, Loot>;
  wanted: Set<string>;
  skip: Map<number, number>;
  /** 7w: the drops of ores the bot mined that the dig's pickup did not get (oreDrops.ts): loot within a short walk, whatever they are. */
  mined: Set<number>;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { tossedAt: 0, tossed: new Set(), died: null, firstSeen: new Map(), remembered: new Map(), wanted: new Set(), skip: new Map(), mined: new Set() }));
  return book;
}

function dimensionOf(bot: Bot): string {
  return String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
}

/** The task's own items (the goal's): wanted besides ALWAYS_WORTH, with more slack. */
export function wantItems(bot: Bot, names: readonly string[]): void {
  const book = bookOf(bot);
  book.wanted = new Set(names.map((n) => n.replace(/^minecraft:/, "")));
}

/** The items a success condition asks to hold (an inventory count, in an `all` or `any` too); no wildcards. */
export function goalItems(condition: Condition): string[] {
  switch (condition.type) {
    case "inventory":
    case "chest":
    case "chestItems":
      return condition.item.includes("*") ? [] : [condition.item.replace(/^minecraft:/, "")];
    case "all":
    case "any":
      return [...new Set(condition.of.flatMap(goalItems))];
    default:
      return [];
  }
}

/** 10g: an item entity the bot threw out itself (or dropped dying): no pickup goes for it (killLoot.ts, junk.ts). */
export function ownThrow(bot: Bot, id: number): boolean {
  return bookOf(bot).tossed.has(id);
}

export function isWorth(bot: Bot, name: string): boolean {
  return ALWAYS_WORTH.has(name) || bookOf(bot).wanted.has(name);
}

/**
 * 7w: the drop of an ore the bot mined that its pickup left (it fell out of reach: oreDrops.ts): from now on loot the
 * body gathers when it is safe and lies a short walk off (MINED_WAY, MINED_DOWN), until it is picked up or gone.
 */
export function noteMinedDrop(bot: Bot, id: number): void {
  const book = bookOf(bot);
  book.mined.add(id);
  if (!book.firstSeen.has(id)) book.firstSeen.set(id, Date.now());
}

/** Whether an item entity is one of those (for the tests). */
export function isMinedDrop(bot: Bot, id: number): boolean {
  return bookOf(bot).mined.has(id);
}

const stackOf = (entity: Entity): { name: string; count: number } | null => {
  // An item entity gone before its metadata came has none to read: prismarine-item threw in the
  // packet handler ("reading 'present'"), and the throw stopped the client's packets for good (5q's
  // reach test: the bot frozen, the next teleport never arrived).
  try {
    const item = (entity as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    return item ? { name: item.name, count: item.count } : null;
  } catch {
    return null;
  }
};

/** Keeps the book from now on: when each item was first seen, which went far out of sight, which were picked up. */
export function watchLoot(bot: Bot): void {
  const book = bookOf(bot);
  // What the bot throws out (a gift to a player, give.ts) lands by it within a moment: not loot.
  // 8j: a stack thrown out whole (makeRoom.ts) too.
  const raw = bot as unknown as { toss?: (...args: unknown[]) => Promise<void>; tossStack?: (...args: unknown[]) => Promise<void> };
  for (const key of ["toss", "tossStack"] as const) {
    const original = raw[key];
    if (typeof original !== "function") continue;
    const bound = original.bind(bot);
    raw[key] = async (...args: unknown[]) => {
      book.tossedAt = Date.now();
      try {
        return await bound(...args);
      } finally {
        book.tossedAt = Date.now();
      }
    };
  }
  bot.on("entitySpawn", (entity: Entity) => {
    if (entity.name !== "item") return;
    book.firstSeen.set(entity.id, Date.now());
    if (Date.now() - book.tossedAt < TOSS_MS && bot.entity && entity.position && bot.entity.position.distanceTo(entity.position) < 3) book.tossed.add(entity.id);
    // A death's drop: a death in or by a fortress counts as lost (5l), and elsewhere the death
    // watch says whether to go back for it; the body does not fetch it on its own.
    if (book.died && Date.now() - book.died.t < DEATH_DROP_MS && entity.position && entity.position.distanceTo(book.died.at) < DEATH_DROP_RADIUS) book.tossed.add(entity.id);
  });
  // 7w: an ore's drop its dig's pickup left (blocks.ts digOne).
  bot.on("mined_drop_left" as never, ((id: number) => noteMinedDrop(bot, id)) as never);
  bot.on("playerCollect", (_collector: Entity, collected: Entity) => {
    book.firstSeen.delete(collected.id);
    book.remembered.delete(collected.id);
    book.mined.delete(collected.id);
  });
  bot.on("entityGone", (entity: Entity) => {
    if (entity.name !== "item") return;
    book.tossed.delete(entity.id);
    const stack = stackOf(entity);
    const far = bot.entity && entity.position && bot.entity.position.distanceTo(entity.position) > REMEMBER_BEYOND;
    const seenAt = book.firstSeen.get(entity.id);
    book.firstSeen.delete(entity.id);
    const mined = book.mined.delete(entity.id);
    if (far && stack && seenAt !== undefined && (mined || isWorth(bot, stack.name)) && Date.now() - seenAt < DESPAWN_MS) {
      const p = entity.position;
      book.remembered.set(entity.id, { id: entity.id, ...stack, position: { x: p.x, y: p.y, z: p.z }, dimension: dimensionOf(bot), seenAt, goal: book.wanted.has(stack.name), remembered: true, ...(mined && !isWorth(bot, stack.name) ? { mined: true } : {}) });
    }
  });
  bot.on("death", () => {
    book.skip.clear();
    if (bot.entity?.position) book.died = { at: bot.entity.position.clone(), t: Date.now() };
  });
}

/** What worth picking up lies on the ground now: the items the client sees, and those it remembers out of its range, until their despawn. */
export function lootOnGround(bot: Bot, now = Date.now()): Loot[] {
  const book = bookOf(bot);
  const dimension = dimensionOf(bot);
  const out: Loot[] = [];
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "item" || !entity.position || book.tossed.has(entity.id)) continue;
    const stack = stackOf(entity);
    const mined = book.mined.has(entity.id);
    if (!stack || !(mined || isWorth(bot, stack.name))) continue;
    let seenAt = book.firstSeen.get(entity.id);
    if (seenAt === undefined) book.firstSeen.set(entity.id, (seenAt = now));
    const p = entity.position;
    out.push({ id: entity.id, ...stack, position: { x: p.x, y: p.y, z: p.z }, dimension, seenAt, goal: book.wanted.has(stack.name), ...(mined && !isWorth(bot, stack.name) ? { mined: true } : {}) });
  }
  for (const [id, loot] of book.remembered) {
    if (now - loot.seenAt >= DESPAWN_MS) book.remembered.delete(id);
    else if (loot.dimension === dimension && !bot.entities[id]) out.push(loot);
  }
  // 6f: the bot's own arrows in the ground (ownArrows.ts; a skeleton's cannot be picked up), each a
  // walk over it; seen in the ground a minute at most, so dated from when they came to lie there.
  // Not in the End: the walks there are the dragon fight's (the misses at the crystals fall far off).
  for (const arrow of dimension === "the_end" ? [] : ownArrowsInGround(bot, now)) {
    out.push({ id: arrow.id, name: "arrow", count: 1, position: arrow.position, dimension, seenAt: arrow.since, goal: book.wanted.has("arrow") });
  }
  return out;
}

const distance = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * The items to walk to, nearest first (5l): seen now (not only remembered), young enough and near
 * enough in a straight line for their kind (the way itself is weighed when the walk is planned), not
 * one a walk just failed to get; 22d2: none in or near the `clouds` (gatherKnobs.clearOfClouds).
 */
export function gatherPlan(loot: readonly Loot[], here: Vec3Like, now: number, skip: ReadonlyMap<number, number> = new Map(), clouds: readonly BreathCloud[] = []): Loot[] {
  return loot
    .filter((l) => !l.remembered)
    // 22d2 (gatherKnobs.clearOfClouds): not while it lies in a cloud or near one (breath.ts clearOf).
    .filter((l) => clouds.every((c) => clearOf(c, { x: Math.floor(l.position.x), y: Math.floor(l.position.y), z: Math.floor(l.position.z) })))
    .filter((l) => now - l.seenAt < (l.goal ? GATHER_AGE_MS.goal : GATHER_AGE_MS.worth))
    .filter((l) => (l.mined ? minedInReach(l.position, here) : distance(l.position, here) <= (l.goal ? GATHER_WAY.goal : GATHER_WAY.worth)))
    .filter((l) => !(skip.has(l.id) && now - (skip.get(l.id) ?? 0) < SKIP_MS))
    .sort((a, b) => distance(a.position, here) - distance(b.position, here));
}

/** 7w: a mined drop near enough to fetch: within MINED_WAY in a straight line and no more than MINED_DOWN below the feet. */
export function minedInReach(p: Vec3Like, here: Vec3Like): boolean {
  return distance(p, here) <= MINED_WAY && p.y >= Math.floor(here.y + 0.05) - MINED_DOWN;
}

/** Whether the way the pathfinder plans is within the bounds: its length (blocks walked) and cost; a mined drop's within MINED_WAY. */
export function cheapWay(length: number, cost: number, goal: boolean, mined = false): boolean {
  return length <= (mined ? MINED_WAY : goal ? GATHER_WAY.goal : GATHER_WAY.worth) && cost <= length * CHEAP_WAY_FACTOR + CHEAP_WAY_SLACK;
}

/** An item worth picking up as the observation has it (plain data). */
export interface GroundItem {
  name: string;
  count: number;
  position: Vec3Like;
  distance: number;
  seenSecondsAgo: number;
  outOfSight?: boolean;
}

/** The observation's entries: every such item, the old and far ones too (the model may still choose them), nearest first. */
export function groundItems(bot: Bot, now = Date.now()): GroundItem[] {
  if (!bot.entity) return [];
  const here = bot.entity.position;
  return lootOnGround(bot, now)
    .filter((l) => !l.mined || minedInReach(l.position, here))
    .map((l) => ({
      name: l.name,
      count: l.count,
      position: { x: Math.floor(l.position.x), y: Math.floor(l.position.y), z: Math.floor(l.position.z) },
      distance: Math.round(distance(l.position, here) * 10) / 10,
      seenSecondsAgo: Math.round((now - l.seenAt) / 1000),
      ...(l.remembered ? { outOfSight: true } : {})
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 8);
}

/** The observation's line for them. */
export function groundLine(items: readonly GroundItem[]): string {
  if (items.length === 0) return "";
  const parts = items.slice(0, 6).map((l) => {
    const left = Math.max(0, DESPAWN_MS / 1000 - l.seenSecondsAgo);
    return `${l.name} x${l.count} at (${l.position.x}, ${l.position.y}, ${l.position.z}) ${Math.round(l.distance)} blocks away, seen ${l.seenSecondsAgo} s ago (gone within ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")})${l.outOfSight ? ", out of sight now" : ""}`;
  });
  return `ON THE GROUND, worth picking up: ${parts.join("; ")}. The body picks up those near and recent itself when nothing is about; the others are yours to fetch or leave.`;
}

/** Why the spot of an item is not safe: a blaze or ghast near it, another hostile at it. */
function dangerAt(bot: Bot, p: Vec3Like): string | null {
  const at = new Vec3(p.x, p.y, p.z);
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: 48 })) {
    const d = at.distanceTo(new Vec3(e.position.x, e.position.y, e.position.z));
    if ((e.name === "blaze" || e.name === "ghast") && d <= ITEM_CLEAR_OF_SHOOTERS) return `${e.name} ${Math.round(d)} from it`;
    if (d <= ITEM_CLEAR_OF) return `${e.name} ${Math.round(d)} from it`;
  }
  return null;
}

/** Plans the way to an item (the bot's movements, a second at most); its length and cost, or null. */
export async function wayTo(bot: Bot, p: Vec3Like): Promise<{ length: number; cost: number } | null> {
  const pf = bot.pathfinder as unknown as {
    movements: unknown;
    getPathFromTo: (m: unknown, s: Vec3, g: unknown, o: unknown) => Generator<{ result: { status: string; path: Array<{ x: number; y: number; z: number }>; cost: number } }>;
  };
  const gen = pf.getPathFromTo(pf.movements, bot.entity.position, new goals.GoalNear(p.x, p.y, p.z, 1), { timeout: 1000 });
  let r = gen.next().value?.result;
  while (r && r.status === "partial") {
    await new Promise((resolve) => setImmediate(resolve));
    r = gen.next().value?.result;
  }
  if (!r || r.status !== "success") return null;
  let length = 0;
  let from = bot.entity.position.floored();
  for (const node of r.path) {
    length += Math.hypot(node.x - from.x, node.y - from.y, node.z - from.z);
    from = new Vec3(node.x, node.y, node.z);
  }
  return { length, cost: r.cost };
}

/** Whether a gathering is wanted now: the reason, or null. */
export function gatherWanted(bot: Bot): string | null {
  if (!bot.entity) return null;
  const now = Date.now();
  const plan = gatherPlan(lootOnGround(bot, now), bot.entity.position, now, bookOf(bot).skip, gatherClouds(bot));
  if (plan.length === 0) return null;
  if (notSafeToTidy(bot)) return null;
  const names = new Map<string, number>();
  for (const l of plan) names.set(l.name, (names.get(l.name) ?? 0) + l.count);
  return `${[...names].map(([n, c]) => `${c} ${n}`).join(", ")} on the ground near, nothing about`;
}

/**
 * Walks to the items worth it, nearest first, within the bounds, and picks them up; stops when it is
 * no longer safe. Lava and deadly edges are the pathfinder's own rules (nav.ts): no way through lava,
 * none over a deadly drop.
 */
export async function gatherLoot(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const got = new Map<string, number>();
  const left: string[] = [];
  let stopped: string | null = null;
  for (let n = 0; n < GATHER_MAX; n++) {
    const unsafe = notSafeToTidy(bot);
    if (unsafe) {
      stopped = unsafe;
      break;
    }
    const now = Date.now();
    const [next] = gatherPlan(lootOnGround(bot, now), bot.entity.position, now, book.skip, gatherClouds(bot));
    if (!next) break;
    const skipIt = (why: string): void => {
      book.skip.set(next.id, Date.now());
      left.push(`${next.name} at (${Math.floor(next.position.x)}, ${Math.floor(next.position.y)}, ${Math.floor(next.position.z)}): ${why}`);
    };
    const danger = dangerAt(bot, next.position);
    if (danger) {
      skipIt(danger);
      continue;
    }
    // 8j: no slot for it (none free, no stack with room): room made first (the model says what can go, makeRoom.ts),
    // thrown away from it; with none made it is left, not walked to in vain.
    if (!roomForItem(bot, next.name)) {
      const made = await makeRoom(ctx, { wanted: [next.name], asking: `the gathering of ${next.name} lying near`, away: [next.position] });
      if (!roomForItem(bot, next.name)) {
        skipIt(`no slot for it (${made.skipped ?? "nothing thrown out"})`);
        continue;
      }
    }
    // The walk and the wait stop the moment it is no longer safe (tidy.ts, whileSafe).
    let failed: string | null = null;
    const walk = await whileSafe(ctx, async (safe) => {
      if (bot.entity.position.distanceTo(new Vec3(next.position.x, next.position.y, next.position.z)) > 1.2) {
        const way = await wayTo(bot, next.position);
        if (!way) return void (failed = "no way there");
        if (!cheapWay(way.length, way.cost, next.goal, next.mined === true)) return void (failed = `the way is ${Math.round(way.length)} blocks at a cost of ${Math.round(way.cost)}`);
        try {
          await runGoal(safe, new goals.GoalNear(next.position.x, next.position.y, next.position.z, 1), 8000 + way.length * 400, `pick up ${next.name}`);
        } catch (error) {
          if (safe.signal.aborted) throw error;
          return void (failed = error instanceof Error ? error.message : String(error));
        }
      }
      // Beside it the server picks it up (once its pickup delay is over); onto its cell if not.
      let taken = await waitFor(safe, () => !bot.entities[next.id], 1500, 50);
      const still = bot.entities[next.id];
      if (!taken && still) {
        const cell = still.position.floored();
        await runGoal(safe, new goals.GoalBlock(cell.x, cell.y, cell.z), 4000, `onto ${next.name}`).catch(() => undefined);
        taken = await waitFor(safe, () => !bot.entities[next.id], 1500, 50);
      }
      if (!taken) failed = "not picked up beside it";
    });
    if (walk.stopped) {
      stopped = walk.stopped;
      break;
    }
    if (failed) skipIt(failed);
    else got.set(next.name, (got.get(next.name) ?? 0) + next.count);
  }
  const picked = [...got].map(([name, count]) => `${count} ${name}`).join(", ");
  return `${picked ? `picked up ${picked}` : "picked up nothing"}${left.length ? `; left ${left.slice(0, 3).join("; ")}` : ""}${stopped ? `; stopped: ${stopped}` : ""}`;
}
