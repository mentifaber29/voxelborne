// The must-have drops of a kill picked up by the body at once (round 10g). The owner, 2026-11-25 (z10a-s5), translated:
// "When it kills an enderman it should pick the pearls up, just like the arrows" and "blaze rods should be picked up
// automatically too". In z10a-s5 at 86.7 min the defend reflex killed an enderman with the shield between its swings
// (shield.ts's fight picks nothing up), the pearl lay 2.9 blocks off, and the model's next program (waiting for the
// reaction) started 4 ms after it ended; its goTo walked away. The gathering (loot.ts) waits for 10 s without a hurt and
// health 16, and runs between programs only: it never came. At 107 to 111 min two rods lay 1.3 to 3 blocks from the bot
// for 66 s among blazes (the gathering's rule: no blaze within 24), and the model fetched them itself with four programs.
//
// So, narrowly, for ender pearls and blaze rods (KILL_LOOT) lying within KILL_LOOT_REACH of the bot, as a player picks
// up what falls at its feet: a walk of KILL_LOOT_WAY at most, no block dug or placed, no drop of more than 2 (pickup
// movements), while nothing hostile is at hand (KILL_LOOT_CLEAR of the bot or the item), no projectile is coming and the
// health is KILL_LOOT_HEALTH or more (looked at every 100 ms on the way: it stops the moment that changes, or a hurt).
// - At the end of a fight's reaction (reflexes.ts react: defend, the fights, the guard, the break-off), inside it: the
//   program waiting for the reaction starts after the pickup.
// - Between programs, and into a program's walk or wait (goTo, collect, wait: the chicken watcher's cut, chickens.ts),
//   the bot free (on the ground, digging and building nothing): the program is cut once and the model runs it again.
// Not in the End (the dragon fight's walks), the blaze cage (its own pickup), a boat, water. Room in a full inventory:
// the room request (makeRoom.ts roomForDrop), as a kill's pickup asks it. Other drops (string, bones, arrows) stay the gathering's.
//
// 14h, the owner (2026-11-29, translated): "I had also seen that when it kills hoglins it generally does not pick up the meat
// they drop. It should always pick it up, even when it has food enough." Neither pickup knew it: this one took pearls, rods
// and eyes only, the gathering (loot.ts ALWAYS_WORTH) no porkchop; the meat came in only by chance (the bot on it) or with
// the model's own mc.attack after (combat.ts picks up a kill's drops). In the snapshot's full runs of 2026-11-29 (z13a-s1 to
// z13q-s7) the reflexes killed 14 hoglins (defend, off_the_rim): no porkchop more carried 60 s after 6 of them, the next
// program begun 0 ms after the reaction's end (z13a-s1 102.75 min, z13i-s3 131.86, z13j-s1 149.13, z13p-s6 96.91). So in
// the Nether a hoglin's meat (HOGLIN_MEAT: raw, or cooked when it died burning; its leather may lie) is kill loot too, by
// the same rule: within the reach, a short walk with no dig, no block placed and no drop over 2 (the pathfinder keeps off
// lava, lavaGuard.ts below every step), nothing hostile at hand (a mob at hand is fought first, as ever), after the fight
// inside its reaction and between programs. A porkchop in the Nether is a hoglin's (no pigs there). The knob
// killLootKnobs.hoglinMeat (HOGLIN_MEAT_PICKUP=off) is the line.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { liesOnABlock, settled as dropSettled } from "./blocks";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { callsInFlight, programCode } from "./calls";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { simpleJumpsOnly } from "./jumps";
import { ownThrow } from "./loot";
import { roomForDrop, thrownByBody } from "./makeRoom";
import { MUST_PICK } from "./roomChoice";
import { runGoal } from "./nav";
import { nearbyEntities } from "./observe";
import { inSightOnly, perceptionOf } from "./perception";
import { shotComing } from "./shield";
import { entityInSight } from "./sight";

/** The drops never left at hand: 10l's MUST_PICK (pearls, rods, eyes: z10a-s5's pearl and rods, what the eyes are made of). */
export const KILL_LOOT: ReadonlySet<string> = MUST_PICK;
/** 14h: a hoglin's meat, raw or (killed burning) cooked: kill loot in the Nether, whatever food is carried (the owner). */
export const HOGLIN_MEAT: ReadonlySet<string> = new Set(["porkchop", "cooked_porkchop"]);
/** 14h: the hoglin's meat picked up (on, the default) or not (off: the line). */
export const killLootKnobs: { hoglinMeat: boolean } = { hoglinMeat: process.env.HOGLIN_MEAT_PICKUP !== "off" };
const KILL_LOOT_NETHER: ReadonlySet<string> = new Set([...KILL_LOOT, ...HOGLIN_MEAT]);

/** 14h: what is picked up at hand in a dimension: KILL_LOOT, and in the Nether the hoglin's meat too. Pure but for the knob. */
export function killLootNames(dimension: string): ReadonlySet<string> {
  return dimension === "the_nether" && killLootKnobs.hoglinMeat ? KILL_LOOT_NETHER : KILL_LOOT;
}
/** Picked up when this near the bot's feet (straight line): z10a-s5's pearl 2.9 off, the rods 1.3 to 3. */
export const KILL_LOOT_REACH = 4.5;
/** The walk there at most this long (the pathfinder's way). */
export const KILL_LOOT_WAY = 6;
/** No hostile this near the bot or the item. */
export const KILL_LOOT_CLEAR = 4;
/**
 * 14h: for a hoglin's meat no hostile this near the bot or the meat (a hoglin's charge covers 8 in some 2 s): the owner's
 * lava rules by danger (with a mob at the bot, keep off the edges and lava) and "a mob at hand fought first". The suite of
 * 11p (rimFence11p, pair 2): the meat's pickup cut into the wait with the second hoglin 4.1 off, 3.4 blocks along a rim over
 * lava. The pearls and rods keep KILL_LOOT_CLEAR.
 */
export const HOGLIN_MEAT_CLEAR = 8;
/** Nor under this health (a flight's or a break-off's: those come first in the tick anyway). */
export const KILL_LOOT_HEALTH = 10;
/** The whole pickup at most this long. */
export const KILL_LOOT_MS = 8000;
/** In the vanilla profile an item beyond this is picked up only in sight (10l's rule for pearls). */
const SEEN_WITHIN = 4;
/** An item a pickup did not get (no way, not taken) is left this long. */
const SKIP_MS = 30_000;
/** A program cut for it not again within this. */
const CUT_AGAIN_MS = 10_000;
/**
 * A kill's drop falls from where the mob died (a blaze hovers 1 to 3 up): the stand is planned once it rests (blocks.ts
 * `settled`: on a block's top, or its height unchanged 1.2 s), this long at most (the coordinator's review: a rod planned at
 * (8202, 202, 8201) in the air found no stand within reach of it, "no way there", and lay 2.4 off the bot after).
 */
const DROP_REST_MS = 3500;
/**
 * Where the game gives an item to a player standing at `feet` (a cell's middle for a plan): the player's box (0.6 wide, 1.8
 * high) grown 1 sideways and 0.5 up and down meets the item's (0.25): the item's middle within 1.425 sideways, its bottom
 * from 0.75 under the feet to 2.3 over them; a little margin kept (1.2 sideways, -0.7 to 2.25). Pure.
 */
export function givenFrom(feet: Vec3Like, item: Vec3Like): boolean {
  return Math.abs(item.x - feet.x) <= 1.2 && Math.abs(item.z - feet.z) <= 1.2 && item.y >= feet.y - 0.7 && item.y <= feet.y + 2.25;
}
/** The program calls the pickup may cut: a walk, a gathering's walk, a wait (chickens.ts CUTTABLE_CALLS). */
export const CUTTABLE_CALLS: ReadonlySet<string> = new Set(["goTo", "collect", "wait"]);
/** A program that names them is the model's own pickup: left to it. */
const OWN_PICKUP = /ender_pearl|blaze_rod|porkchop/;

export interface KillLootItem {
  id: number;
  name: string;
  count: number;
  position: Vec3Like;
  /** From the bot's feet, straight. */
  distance: number;
}

interface Book {
  /** Items a pickup did not get, until when they are left. */
  skip: Map<number, number>;
  cutQuietUntil: number;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { skip: new Map(), cutQuietUntil: 0 }));
  return book;
}

/** For the trace (runner.ts): what the pickup saw and did. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("kill_loot", data);
  } catch {
    // a listener's trouble is not the body's
  }
}

const stackOf = (entity: Entity): { name: string; count: number } | null => {
  try {
    const item = (entity as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    return item ? { name: item.name, count: item.count } : null;
  } catch {
    return null;
  }
};

/** Pure: the ones to pick up, nearest first: KILL_LOOT (14h: `names`, the Nether's with the hoglin's meat), within the reach, not left for now. */
export function killLootPlan(items: readonly KillLootItem[], skip: ReadonlyMap<number, number> = new Map(), now = Date.now(), names: ReadonlySet<string> = KILL_LOOT): KillLootItem[] {
  return items
    .filter((i) => names.has(i.name) && i.distance <= KILL_LOOT_REACH && !((skip.get(i.id) ?? 0) > now))
    .sort((a, b) => a.distance - b.distance);
}

/** The pearls and rods (14h: in the Nether a hoglin's meat) lying within the reach now (not the bot's own throws; in the vanilla profile beyond 4 only in sight). */
export function killLootNear(bot: Bot, now = Date.now()): KillLootItem[] {
  if (!bot.entity) return [];
  const book = bookOf(bot);
  for (const [id, until] of book.skip) if (until <= now) book.skip.delete(id);
  const here = bot.entity.position;
  const vanilla = inSightOnly(perceptionOf(bot));
  const thrown = thrownByBody(bot);
  const names = killLootNames(normalizeDimension(bot.game?.dimension));
  const out: KillLootItem[] = [];
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "item" || !e.position || ownThrow(bot, e.id) || thrown.has(e.id)) continue;
    const distance = e.position.distanceTo(here);
    if (distance > KILL_LOOT_REACH) continue;
    const stack = stackOf(e);
    if (!stack || !names.has(stack.name)) continue;
    if (vanilla && distance > SEEN_WITHIN && !entityInSight(bot, e)) continue;
    out.push({ id: e.id, ...stack, position: { x: e.position.x, y: e.position.y, z: e.position.z }, distance: Math.round(distance * 10) / 10 });
  }
  return killLootPlan(out, book.skip, now, names);
}

/** What the pickup's rule weighs (pure, for the tests). */
export interface KillLootSafety {
  dimension: string;
  health: number;
  /** A projectile in flight at the bot (or a bow drawn at it), named. */
  projectile: string | null;
  /** The hostiles about: name, distance from the bot and from the nearest item to take. */
  hostiles: ReadonlyArray<{ name: string; fromBot: number; fromItem: number }>;
  caged: boolean;
  riding: boolean;
  wet: boolean;
  /** 14h: no hostile this near (HOGLIN_MEAT_CLEAR when a hoglin's meat is among the items); KILL_LOOT_CLEAR when absent. */
  clear?: number;
}

/** Why not now (the first rule that fails), or null. */
export function killLootUnsafe(s: KillLootSafety): string | null {
  if (s.dimension === "the_end") return "in the End";
  if (s.caged) return "in the blaze cage (its own pickup)";
  if (s.riding) return "in a boat";
  if (s.wet) return "in water";
  if (s.health < KILL_LOOT_HEALTH) return `health ${Math.round(s.health)}/20`;
  if (s.projectile) return `a ${s.projectile} coming`;
  const near = [...s.hostiles].sort((a, b) => Math.min(a.fromBot, a.fromItem) - Math.min(b.fromBot, b.fromItem)).find((h) => Math.min(h.fromBot, h.fromItem) <= (s.clear ?? KILL_LOOT_CLEAR));
  if (near) return `${near.name} ${Math.round(Math.min(near.fromBot, near.fromItem))} blocks away`;
  return null;
}

/** The rule on the bot now, for the items to take (the nearest one's spot counts for the mobs). */
export function killLootUnsafeNow(bot: Bot, items: readonly KillLootItem[] = killLootNear(bot)): string | null {
  if (!bot.entity) return "not in the world";
  const spots = items.map((i) => new Vec3(i.position.x, i.position.y, i.position.z));
  const clear = items.some((i) => HOGLIN_MEAT.has(i.name)) ? HOGLIN_MEAT_CLEAR : KILL_LOOT_CLEAR;
  const hostiles = nearbyEntities(bot, { kind: "hostile", maxDistance: KILL_LOOT_REACH + clear + 2 }).flatMap((e) => {
    const p = bot.entities[e.id]?.position;
    if (!p) return [];
    const fromItem = spots.length ? Math.min(...spots.map((s) => s.distanceTo(p))) : Infinity;
    return [{ name: e.name, fromBot: e.distance, fromItem }];
  });
  return killLootUnsafe({
    dimension: normalizeDimension(bot.game?.dimension),
    health: bot.health,
    projectile: shotComing(bot, false)?.name ?? null,
    hostiles,
    caged: cagePhase(bot) !== null,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    wet: eyesInWater(bot) || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true,
    clear
  });
}

/** What the tick weighs (pure, for the tests). */
export interface KillLootWatchState {
  /** A program runs; the mc calls it has in flight (calls.ts). */
  busy: boolean;
  calls: string[];
  /** The running program names pearls or rods: its own pickup. */
  ownPickup: boolean;
  /** On the ground, digging, building, using the hand for nothing. */
  free: boolean;
  fighting: boolean;
  now: number;
  cutQuietUntil: number;
  items: readonly KillLootItem[];
  /** Why not (killLootUnsafeNow); asked last. */
  unsafe: () => string | null;
}

export interface KillLootCall {
  why: string;
  /** It cuts into the running program. */
  cut: boolean;
}

/** Whether to pick them up now (between programs, or cutting a walk or a wait), and why; null when not. */
export function judgeKillLoot(s: KillLootWatchState): KillLootCall | null {
  if (s.fighting || s.items.length === 0) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || !s.free || s.ownPickup) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUTTABLE_CALLS.has(c))) return null;
    cut = true;
  }
  if (s.unsafe()) return null;
  return { why: `${lootWords(s.items)} at hand${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`, cut };
}

function lootWords(items: readonly KillLootItem[]): string {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.name, (counts.get(i.name) ?? 0) + i.count);
  const nearest = items[0];
  return `${[...counts].map(([n, c]) => `${c} ${n}`).join(", ")} lying ${nearest ? `${nearest.distance} blocks away` : "near"}`;
}

/** The tick's look (Reflexes.tick, before the chores): a pickup to start, or null. */
export function killLootWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }): KillLootCall | null {
  if (!bot.entity) return null;
  const items = killLootNear(bot);
  if (items.length === 0) return null;
  const book = bookOf(bot);
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !bot.getControlState?.("sneak");
  const now = Date.now();
  const call = judgeKillLoot({
    busy: host.busy,
    calls: host.busy ? callsInFlight(bot) : [],
    ownPickup: host.busy && OWN_PICKUP.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    now,
    cutQuietUntil: book.cutQuietUntil,
    items,
    unsafe: () => killLootUnsafeNow(bot, items)
  });
  if (call?.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  return call;
}

/** The pickup's moves: a walk only (no dig, no block placed, no tower), simple jumps, no drop of more than 2. */
export function pickupMovements(usual: Movements): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual) as Movements & { scafoldingBlocks: number[] };
  m.canDig = false;
  m.scafoldingBlocks = [];
  m.allow1by1towers = false;
  simpleJumpsOnly(m, usual);
  m.maxDropDown = 2;
  return m;
}

/** A walk that ends at a stand where the game gives the item (givenFrom), not in the item's own cell: from beside or under it. */
class GoalGiven extends goals.Goal {
  constructor(private readonly item: Vec3Like) {
    super();
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.hypot(this.item.x - (node.x + 0.5), this.item.z - (node.z + 0.5)) + Math.abs(this.item.y - node.y);
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return givenFrom({ x: node.x + 0.5, y: node.y, z: node.z + 0.5 }, this.item);
  }
}

/** The way there with the pickup's moves: its length, or null with none (a second's search at most). */
async function wayLength(bot: Bot, movements: Movements, item: Vec3Like): Promise<number | null> {
  type Step = { x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] };
  type Result = { status: string; path: Step[] };
  const pf = bot.pathfinder as unknown as {
    getPathFromTo: (m: unknown, s: Vec3, g: unknown, o: unknown) => Generator<{ result: Result }>;
  };
  const gen = pf.getPathFromTo(movements, bot.entity.position, new GoalGiven(item), { timeout: 1000 });
  let r: Result | undefined = gen.next().value?.result;
  while (r && r.status === "partial") {
    await new Promise((resolve) => setImmediate(resolve));
    r = gen.next().value?.result;
  }
  if (!r || r.status !== "success") return null;
  if (r.path.some((n: Step) => (n.toBreak?.length ?? 0) > 0 || (n.toPlace?.length ?? 0) > 0)) return null;
  let length = 0;
  let from = bot.entity.position.floored();
  for (const node of r.path) {
    length += Math.hypot(node.x - from.x, node.y - from.y, node.z - from.z);
    from = new Vec3(node.x, node.y, node.z);
  }
  return length;
}

/**
 * Picks up the pearls and rods at hand, nearest first, while the rule holds (looked at every 100 ms, and any hurt
 * stops it): room made first where no slot takes one (the room request), a walk with the pickup's moves to where the
 * game gives it, then onto its cell once. What it got and what it left, in words.
 */
export async function pickUpKillLoot(ctx: ActionContext, limitMs = KILL_LOOT_MS): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const deadline = Date.now() + limitMs;
  const got = new Map<string, number>();
  const left: string[] = [];
  let stopped: string | null = null;
  const tried = new Set<number>();
  const usual = bot.pathfinder.movements;
  const moves = pickupMovements(usual);
  const startHealth = bot.health;
  const leave = (item: KillLootItem, why: string): void => {
    book.skip.set(item.id, Date.now() + SKIP_MS);
    left.push(`${item.name} at (${Math.floor(item.position.x)}, ${Math.floor(item.position.y)}, ${Math.floor(item.position.z)}): ${why}`);
  };
  while (Date.now() < deadline) {
    throwIfAborted(ctx);
    const items = killLootNear(bot).filter((i) => !tried.has(i.id));
    const next = items[0];
    if (!next) break;
    const unsafe = killLootUnsafeNow(bot, items);
    if (unsafe) {
      stopped = unsafe;
      break;
    }
    tried.add(next.id);
    // Room by the room request where no slot takes it (makeRoom.ts roomForDrop, as a dig's or a kill's pickup asks it;
    // 10l makes it sure for pearls and rods there).
    const room = await roomForDrop(ctx, next.name, next.position);
    if (!room.fits) {
      leave(next, `no slot for it (${room.made?.skipped ?? "nothing thrown out"})`);
      continue;
    }
    // A drop still in the air (a blaze's from its hover): its rest waited for before the stand is planned.
    const lying = bot.entities[next.id]?.position;
    if (lying && !liesOnABlock(bot, lying)) await dropSettled(ctx, next.id, Date.now() + DROP_REST_MS);
    const at = (): Vec3Like | null => {
      const p = bot.entities[next.id]?.position;
      return p ? { x: p.x, y: p.y, z: p.z } : null;
    };
    let failed: string | null = null;
    const walk = await whileKillLootSafe(ctx, startHealth, async (safe) => {
      for (let leg = 0; leg < 2 && bot.entities[next.id]; leg++) {
        const p = at();
        if (!p) break;
        if (!givenFrom(bot.entity.position, p)) {
          const length = await wayLength(bot, moves, p);
          if (length === null) return void (failed = "no way there on foot (no digging or building for it)");
          if (length > KILL_LOOT_WAY) return void (failed = `the way is ${Math.round(length)} blocks`);
          bot.pathfinder.setMovements(moves);
          try {
            await runGoal(safe, new GoalGiven(p), Math.max(1500, Math.min(deadline - Date.now(), 2000 + length * 600)), `pick up ${next.name}`);
          } catch (error) {
            if (safe.signal.aborted) throw error;
            failed = error instanceof Error ? error.message : String(error);
          } finally {
            bot.pathfinder.setMovements(usual);
          }
        }
        // Beside it the server gives it once its pickup delay is over (half a second after a death).
        if (await waitFor(safe, () => !bot.entities[next.id], 1500, 50)) return void (failed = null);
      }
      if (bot.entities[next.id]) failed ??= "not picked up beside it";
    });
    if (walk.stopped) {
      stopped = walk.stopped;
      break;
    }
    if (failed) leave(next, failed);
    else if (!bot.entities[next.id]) got.set(next.name, (got.get(next.name) ?? 0) + next.count);
  }
  const picked = [...got].map(([name, count]) => `${count} ${name}`).join(", ");
  const words = `${picked ? `picked up ${picked}` : "picked up nothing"}${left.length ? `; left ${left.slice(0, 3).join("; ")}` : ""}${stopped ? `; stopped: ${stopped}` : ""}`;
  note(bot, { got: Object.fromEntries(got), left: left.length, ...(stopped ? { stopped } : {}) });
  return words;
}

/** Runs `work` aborted the moment the rule fails or the bot is hurt (looked at every 100 ms); `stopped` says why. */
async function whileKillLootSafe(ctx: ActionContext, startHealth: number, work: (ctx: ActionContext) => Promise<void>): Promise<{ stopped?: string }> {
  const { bot } = ctx;
  const controller = new AbortController();
  const outer = (): void => controller.abort(ctx.signal.reason);
  if (ctx.signal.aborted) controller.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", outer);
  let stopped: string | undefined;
  let health = Math.max(startHealth, bot.health);
  const timer = setInterval(() => {
    const hurt = bot.health < health - 0.01;
    health = Math.max(bot.health, 0);
    const why = hurt ? "hurt on the way" : killLootUnsafeNow(bot);
    if (why && !stopped) {
      stopped = why;
      controller.abort(`no longer safe: ${why}`);
    }
  }, 100);
  try {
    await work({ ...ctx, signal: controller.signal });
    return {};
  } catch (error) {
    if (stopped && !ctx.signal.aborted) return { stopped };
    throw error;
  } finally {
    clearInterval(timer);
    ctx.signal.removeEventListener("abort", outer);
  }
}

/** For the tests: forgets the book of a bot. */
export function forgetKillLoot(bot: Bot): void {
  books.delete(bot);
}
