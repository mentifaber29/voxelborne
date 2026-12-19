// The water bucket kept full (round 10t). The owner, 2026-11-26 (translated): "The water bucket is part of
// his basic kit. Add that this bucket, when it is empty, is filled with water automatically when he sees water and the
// bucket is still empty. His basic kit is a water bucket, not an empty bucket. That way he saves a trip up when casting
// the portal, because there he mostly has only an empty bucket in the inventory."
//
// Why the runs carried it empty (docs/phases/10t.md): 7p's fill (earlyGear.ts) ran only between programs, in the quiet
// moment of the whole gear check, at a source within 8 and 3 below to 1 over the feet. A run's bot is in a program
// nearly all the time: z10l-s6 made its bucket at y 16 (48.7 min) and was idle only seconds between programs until the
// cast at y -55 (81.6 min), through 9 minutes of gatherFood at the surface that passed a lake ("water that way" at 65.5)
// and two collects of logs; the cast said "needs a water_bucket", the model climbed 120 blocks to the water and drowned
// there. z10f-s3 carried two empty buckets from y -10 and -22 and went from y 17 to the surface and down to -54 for it.
//
// So, narrowly, as a player fills his bucket at the water he sees:
// - What: an empty bucket carried and neither a water bucket nor a lava bucket (with a water bucket a second bucket
//   stays empty, the cast's spare for the lava before the water runs, 12a; a lava bucket is the model's or the cast's: left as it is). No bucket is made
//   here (that stays earlyGear.ts's), and none filled when the empty ones lie in one stack with no slot free (the filled
//   one would drop: castPortal.ts fillLosesBucket).
// - Where: in the overworld (water boils away in the Nether); in the End (11f) only the water clutch's own water that the fall
//   reflex could not take back (fallBreak.ts clutchWaterLeft: the End has no water of its own); a still source (the
//   game fills from a source only) whose top is open, in sight from the eyes within FILL_SIGHT, its level from
//   FILL_BELOW under the feet to 1 over them; not one a fill failed at lately (FILL_SKIP_MS), nor water the bot poured
//   itself with useOn lately (use.ts pouredLately: the model's pour is its own, z10j-s1 poured its bucket out on purpose).
// - When: the body free (on the ground, out of water, no dig or build, the hand free, no item in use, not riding, no
//   blaze-cage phase), no fight, nothing near by the gathering's rule and the chores' cut (gearDanger.ts); between
//   programs, or cutting into a program's walk or wait (goTo, collect, wait: killLoot.ts's CUTTABLE_CALLS) once, not
//   again within FILL_CUT_AGAIN_MS, and never a program that names a bucket or the cast (its own bucket work: a useOn with
//   a bucket, mc.castPortal, which fills and pours the buckets itself and has the hand through its one call).
// - How: a walk of FILL_WAY at most to a dry stand with the water's top in reach (walk only: no dig, no block placed, no
//   drop over 2: killLoot.ts pickupMovements), then useOn("bucket", source). A source not reached or not filled is left
//   for FILL_SKIP_MS.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { callsInFlight, programCode } from "./calls";
import { throwIfAborted, type ActionContext } from "./context";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { CUTTABLE_CALLS, pickupMovements } from "./killLoot";
import { runGoal } from "./nav";
import { blockInSight, eyePosition } from "./sight";
import { safetyOf } from "./tidy";
import { pouredLately, useOn } from "./use";
import { clutchWaterLeft } from "./fallBreak";

/** A source this near the eyes (to its cell's middle) and in sight is filled at: the brief's 8 off and a margin. */
export const FILL_SIGHT = 10;
/** The source's level from this far under the feet to 1 over them (a pond below a bank, a puddle at the feet). */
export const FILL_BELOW = 4;
/** The walk to a stand in reach at most this long (the pathfinder's way). */
export const FILL_WAY = 14;
/** A stand's eyes within this of the water's top (the player's 4.5, a margin for the aim). */
export const FILL_STAND_REACH = 4;
/** The whole fill at most this long. */
export const BUCKET_FILL_MS = 15_000;
/** A source a fill failed at is left this long (7p's FILL_AGAIN_MS). */
export const FILL_SKIP_MS = 120_000;
/** A program cut for a fill not again within this. */
export const FILL_CUT_AGAIN_MS = 30_000;
/** The water looked for at most this often (findBlocks and the sight's rays). */
const LOOK_MS = 1000;
/** A program that names a bucket or the cast: the model's own bucket work, never cut for a fill. */
export const OWN_BUCKET_PROGRAM = /bucket|castPortal/;

export interface BucketCount {
  empty: number;
  water: number;
  lava: number;
}

/** What the watcher weighs (pure, for the tests); the costly reads are asked last. */
export interface BucketFillWatch {
  /** "overworld", "the_nether", "the_end". */
  dimension: string;
  buckets: BucketCount;
  /** A fill now would drop the filled bucket: the empty ones in one stack and no slot free. */
  wouldDrop: boolean;
  /** A program runs, and the mc calls it has in flight (calls.ts). */
  busy: boolean;
  calls: readonly string[];
  /** The running program names a bucket or the cast. */
  ownBucket: boolean;
  /** On the ground, out of water, digging and building nothing, the hand free, no item in use, not riding, no cage. */
  free: boolean;
  fighting: boolean;
  now: number;
  cutQuietUntil: number;
  /** Why not by the danger (gatherDanger, choreCut), or null. */
  unsafe: () => string | null;
  /** The source to fill at: the nearest still water in sight by the rule, or null. */
  water: () => { at: Vec3Like; distance: number } | null;
}

export interface BucketFillCall {
  why: string;
  /** It cuts into the running program. */
  cut: boolean;
  at: Vec3Like;
}

/** The dimensions a fill is looked for in: the overworld, and the End for the clutch's own water (waterInSight). */
export function fillDimension(dimension: string): boolean {
  return dimension === "overworld" || dimension === "the_end";
}

/** Whether an empty bucket is to be filled now, and where; null when not (pure). */
export function judgeBucketFill(s: BucketFillWatch): BucketFillCall | null {
  if (!fillDimension(s.dimension)) return null;
  if (s.buckets.empty === 0 || s.buckets.water > 0 || s.buckets.lava > 0) return null;
  if (s.fighting || !s.free || s.wouldDrop) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || s.ownBucket) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUTTABLE_CALLS.has(c))) return null;
    cut = true;
  }
  if (s.unsafe()) return null;
  const w = s.water();
  if (!w) return null;
  return {
    why: `an empty bucket carried, no water bucket: still water in sight at (${w.at.x}, ${w.at.y}, ${w.at.z}), ${Math.round(w.distance)} blocks away${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`,
    cut,
    at: { x: w.at.x, y: w.at.y, z: w.at.z }
  };
}

/** The buckets carried (the 36 slots and the off hand). */
export function bucketsOf(bot: Bot): BucketCount {
  const out: BucketCount = { empty: 0, water: 0, lava: 0 };
  const slots = bot.inventory?.slots ?? [];
  for (let i = 9; i <= 45; i++) {
    const item = slots[i];
    if (item?.name === "bucket") out.empty += item.count;
    else if (item?.name === "water_bucket") out.water += item.count;
    else if (item?.name === "lava_bucket") out.lava += item.count;
  }
  return out;
}

/** Whether a fill now would drop the filled bucket: two or more empty in one slot and no slot free (pure). */
export function fillWouldDrop(items: ReadonlyArray<{ name: string; count: number }>, free: number): boolean {
  return free <= 0 && items.some((i) => i.name === "bucket" && i.count >= 2);
}

/** Whether a stand (its feet's cell) has the water's top in reach of the eyes, not in the water's own cell (pure). */
export function reachesWater(feet: Vec3Like, water: Vec3Like): boolean {
  if (feet.x === water.x && feet.y === water.y && feet.z === water.z) return false;
  const dx = feet.x + 0.5 - (water.x + 0.5);
  const dy = feet.y + 1.62 - (water.y + 0.8);
  const dz = feet.z + 0.5 - (water.z + 0.5);
  return Math.hypot(dx, dy, dz) <= FILL_STAND_REACH;
}

interface Book {
  /** Sources a fill failed at, by "x,y,z": until when they are left. */
  skip: Map<string, number>;
  cutQuietUntil: number;
  lookAt: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { skip: new Map(), cutQuietUntil: 0, lookAt: 0 }));
  return b;
}

const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/**
 * The source to fill at: still water with its top open, in sight within FILL_SIGHT of the eyes, from FILL_BELOW under
 * the feet to 1 over them, not one a fill failed at lately nor one the bot poured itself lately; the nearest; or null.
 */
export function waterInSight(bot: Bot, now = Date.now()): { at: Vec3Like; distance: number } | null {
  const id = bot.registry.blocksByName.water?.id;
  if (id === undefined || !bot.entity) return null;
  const feet = bot.entity.position.floored();
  const eye = eyePosition(bot);
  const skip = bookOf(bot).skip;
  // 11f: in the End only the water the clutch left lying (none of the End's own).
  const left = normalizeDimension(bot.game?.dimension) === "the_end" ? clutchWaterLeft(bot, now) : null;
  if (left && left.length === 0) return null;
  const found = bot
    .findBlocks({ matching: id, maxDistance: FILL_SIGHT + 2, count: 96 })
    .filter((p) => p.y >= feet.y - FILL_BELOW && p.y <= feet.y + 1)
    .filter((p) => !left || left.some((w) => w.equals(p)))
    .map((p) => ({ p, distance: eye.distanceTo(p.offset(0.5, 0.5, 0.5)) }))
    .filter((c) => c.distance <= FILL_SIGHT && (skip.get(key(c.p)) ?? 0) <= now)
    .sort((a, b) => a.distance - b.distance);
  for (const { p, distance } of found) {
    const b = bot.blockAt(p);
    if (Number((b?.getProperties?.() as { level?: unknown } | undefined)?.level ?? 1) !== 0) continue;
    const over = bot.blockAt(p.offset(0, 1, 0));
    if (!over || over.boundingBox !== "empty" || over.name === "water" || over.name === "lava") continue;
    if (pouredLately(bot, p, now)) continue;
    if (!blockInSight(bot, p, eye, FILL_SIGHT)) continue;
    return { at: { x: p.x, y: p.y, z: p.z }, distance };
  }
  return null;
}

/** Why not now by the danger: the gathering's rule by the gear, and the chores' cut (gearDanger.ts); or null. */
function fillUnsafe(bot: Bot): string | null {
  if (!bot.entity) return "not in the world";
  const s = safetyOf(bot);
  return gatherDanger(s, armouredNow(bot)) ?? choreCut(s);
}

/** The tick's look (Reflexes.tick, with the chores): a fill to start, or null. */
export function bucketFillWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): BucketFillCall | null {
  if (!bot.entity || bot.health <= 0) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  const buckets = bucketsOf(bot);
  // The cheap part first: nothing to look for without an empty bucket alone in the overworld (or, 11f, the clutch's water left in the End).
  if (!fillDimension(dimension) || buckets.empty === 0 || buckets.water > 0 || buckets.lava > 0) return null;
  if (dimension === "the_end" && clutchWaterLeft(bot, now).length === 0) return null;
  // Nor in a program that cannot be cut (its calls): the look is not spent there (mc.gatherFood's own look between its
  // steps shares it).
  const calls = host.busy ? callsInFlight(bot) : [];
  if (host.busy && (calls.length === 0 || !calls.every((c) => CUTTABLE_CALLS.has(c)))) return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free =
    !!bot.entity.onGround &&
    !eyesInWater(bot) &&
    !bot.targetDigBlock &&
    !pf?.isBuilding?.() &&
    !pf?.isMining?.() &&
    !host.hand.locked &&
    !bot.usingHeldItem &&
    !(bot as unknown as { vehicle?: unknown }).vehicle &&
    cagePhase(bot) === null;
  const items = bot.inventory.items().map((i) => ({ name: i.name, count: i.count }));
  const freeSlots = bot.inventory.slots.slice(bot.inventory.inventoryStart, bot.inventory.inventoryEnd).filter((s) => !s).length;
  const call = judgeBucketFill({
    dimension,
    buckets,
    wouldDrop: fillWouldDrop(items, freeSlots),
    busy: host.busy,
    calls,
    ownBucket: host.busy && OWN_BUCKET_PROGRAM.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    now,
    cutQuietUntil: book.cutQuietUntil,
    unsafe: () => fillUnsafe(bot),
    water: () => waterInSight(bot, now)
  });
  if (call?.cut) book.cutQuietUntil = now + FILL_CUT_AGAIN_MS;
  return call;
}

/** A walk that ends on a dry stand with the water's top in reach (reachesWater). */
class GoalFillStand extends goals.Goal {
  constructor(
    private readonly water: Vec3Like,
    private readonly wet: (x: number, y: number, z: number) => boolean
  ) {
    super();
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.max(0, Math.hypot(this.water.x - node.x, this.water.y + 1 - node.y, this.water.z - node.z) - FILL_STAND_REACH);
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return reachesWater(node, this.water) && !this.wet(node.x, node.y, node.z);
  }
}

/** The way to the goal with these moves: its length, or null with none or one that digs or places (a second's search at most). */
async function wayLength(bot: Bot, movements: Movements, goal: goals.Goal): Promise<number | null> {
  type Step = { x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] };
  type Result = { status: string; path: Step[] };
  const pf = bot.pathfinder as unknown as { getPathFromTo: (m: unknown, s: Vec3, g: unknown, o: unknown) => Generator<{ result: Result }> };
  const gen = pf.getPathFromTo(movements, bot.entity.position, goal, { timeout: 1000 });
  let r: Result | undefined = gen.next().value?.result;
  while (r && r.status === "partial") {
    await new Promise((resolve) => setImmediate(resolve));
    r = gen.next().value?.result;
  }
  if (!r || r.status !== "success") return null;
  if (r.path.some((n) => (n.toBreak?.length ?? 0) > 0 || (n.toPlace?.length ?? 0) > 0)) return null;
  let length = 0;
  let from = bot.entity.position.floored();
  for (const node of r.path) {
    length += Math.hypot(node.x - from.x, node.y - from.y, node.z - from.z);
    from = new Vec3(node.x, node.y, node.z);
  }
  return length;
}

/**
 * Fills the empty bucket at the source the watcher found: a short walk with the pickup's moves to a dry stand with the
 * water's top in reach (none when the bot stands in reach already), then useOn("bucket"). Stops before a step when the
 * danger rule fails. A source not reached or not filled is left for FILL_SKIP_MS. What it did, in words.
 */
export async function fillBucket(ctx: ActionContext, call: Pick<BucketFillCall, "at">): Promise<string> {
  const { bot } = ctx;
  const at = new Vec3(call.at.x, call.at.y, call.at.z);
  const where = `(${at.x}, ${at.y}, ${at.z})`;
  const leave = (why: string): string => {
    bookOf(bot).skip.set(key(at), Date.now() + FILL_SKIP_MS);
    return `the bucket not filled at ${where}: ${why}; that water left for ${FILL_SKIP_MS / 60000} min`;
  };
  const stopped = (before: string): string | null => {
    const why = fillUnsafe(bot);
    return why ? `stopped before ${before}: ${why}` : null;
  };
  const usual = bot.pathfinder.movements;
  const moves = pickupMovements(usual);
  bot.pathfinder.setMovements(moves);
  try {
    throwIfAborted(ctx);
    const wet = (x: number, y: number, z: number): boolean => {
      const n = bot.blockAt(new Vec3(x, y, z))?.name;
      return n === "water" || n === "lava" || n === "bubble_column";
    };
    const goal = new GoalFillStand(at, wet);
    let walked = 0;
    // In reach where it stands (also in a puddle, as after the water clutch): no walk.
    if (eyePosition(bot).distanceTo(at.offset(0.5, 0.8, 0.5)) > FILL_STAND_REACH) {
      const stop = stopped("the walk to the water");
      if (stop) return stop;
      const length = await wayLength(bot, moves, goal);
      if (length === null) return leave("no way on foot to a dry stand in reach of it (no digging or building for it)");
      if (length > FILL_WAY) return leave(`the way is ${Math.round(length)} blocks`);
      try {
        await runGoal(ctx, goal, Math.max(3000, 2000 + length * 700), `get in reach of the water at ${where}`);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        return leave(error instanceof Error ? error.message.slice(0, 100) : String(error));
      }
      walked = Math.round(length);
    }
    const stop = stopped("the fill");
    if (stop) return stop;
    try {
      await useOn(ctx, "bucket", at);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      return leave(error instanceof Error ? error.message.slice(0, 100) : String(error));
    }
    if (bucketsOf(bot).water === 0) return leave("the bucket came back empty");
    return `the bucket filled at the water at ${where}${walked > 0 ? ` (${walked} blocks walked)` : ""}`;
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}
