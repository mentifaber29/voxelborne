// 6w: the short way to air for the bot's whole box. z1k A (2026-11-22, 150.7 min) drowned in full gear in the
// aquifer its digDown had opened: the stair's air two cells off, behind a lip of granite at the head's height.
// The swim's plan (swim.ts) had the way (down a cell, under the lip, up), but its follower rose too early
// toward the end cell in a clear line, and the head pressed against the lip for 9 s; then the way back along
// the trail did the same until the reflex's time was up (water6w.itest.ts, reproduced on the line). A player
// ducks under the lip and comes up on the other side. Here: a breadth-first way over the feet's cells, each
// open for the 1.8-high box (the feet's cell and the head's), to the nearest cell with air over it, and a
// follower that keeps the box low enough under a solid block over the next cell (its head two over the
// feet), centred before going up or down, the way planned again from where the box is when a step fails.
// Only short ways (SHORT_STEPS); a longer one is the swim's. And the watch on the air reflex's swims
// (watchedSwim): a swim caught on the way is stopped there, for the next way.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { columnPull, eyesInWater, holdsWater } from "./breathing";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { stopNavigation } from "./nav";

export type ShortLookup = (p: Vec3) => Pick<Block, "name" | "boundingBox"> | null;

/** The longest short way, in cells. */
export const SHORT_STEPS = 10;
/** Looked for this far from the feet's cell (across, each way) and up or down. */
const ACROSS = 6;
const UPDOWN = 4;
/** A step's time: then the way counts as lost. */
const STEP_MS = 1500;
/** Under a solid block over the next cell the feet are kept at most this much over the cell's floor (the head 1.8 over them, the block 2). */
const LOW = 0.18;

function solid(b: Pick<Block, "boundingBox"> | null): boolean {
  return !!b && b.boundingBox === "block";
}

function lava(b: Pick<Block, "name"> | null): boolean {
  return !!b && (b.name === "lava" || b.name === "flowing_lava");
}

/** 8h: a cell of a bubble column over magma (it pulls the box down to the magma; no way runs through it). */
function dragsDown(b: Pick<Block, "name" | "boundingBox"> | null): boolean {
  return !!b && b.name === "bubble_column" && columnPull(b as Block) === "down";
}

/** The box fits with its feet in `c`: neither the feet's cell nor the head's solid, no lava in them, (8h) no column over magma. */
export function boxFits(blockAt: ShortLookup, c: Vec3): boolean {
  const feet = blockAt(c);
  const head = blockAt(c.offset(0, 1, 0));
  if (!feet || !head) return false;
  return !solid(feet) && !solid(head) && !lava(feet) && !lava(head) && !dragsDown(feet) && !dragsDown(head);
}

/** With the feet in `c` the eyes are in air: the head's cell open and dry. */
export function airOver(blockAt: ShortLookup, c: Vec3): boolean {
  const head = blockAt(c.offset(0, 1, 0));
  return !!head && head.boundingBox === "empty" && !holdsWater(head as Block) && !lava(head);
}

/**
 * The short way from the feet's cell `from` to the nearest cell whose head's cell is dry air, over cells
 * the box fits in, by the four sides, the corners between them and up and down (pure, for the tests): the
 * cells from `from` on, or null when there is none within SHORT_STEPS.
 */
export function shortWayToAir(blockAt: ShortLookup, from: Vec3, maxSteps = SHORT_STEPS): Vec3[] | null {
  const start = from.floored();
  const key = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
  const parent = new Map<string, Vec3 | null>([[key(start), null]]);
  let frontier = [start];
  const moves = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(1, 0, 1), new Vec3(1, 0, -1), new Vec3(-1, 0, 1), new Vec3(-1, 0, -1)];
  for (let step = 0; step <= maxSteps && frontier.length > 0; step++) {
    const next: Vec3[] = [];
    for (const c of frontier) {
      if (boxFits(blockAt, c) && airOver(blockAt, c)) {
        const way: Vec3[] = [];
        for (let at: Vec3 | null = c; at; at = parent.get(key(at)) ?? null) way.unshift(at);
        return way;
      }
      if (step === maxSteps) continue;
      for (const m of moves) {
        const n = c.plus(m);
        if (Math.abs(n.x - start.x) > ACROSS || Math.abs(n.z - start.z) > ACROSS || Math.abs(n.y - start.y) > UPDOWN) continue;
        if (parent.has(key(n)) || !boxFits(blockAt, n)) continue;
        // Across a corner only with both cells beside it open for the box (no clipping of the corner's block).
        if (m.x !== 0 && m.z !== 0 && (!boxFits(blockAt, c.offset(m.x, 0, 0)) || !boxFits(blockAt, c.offset(0, 0, m.z)))) continue;
        parent.set(key(n), c);
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}

/**
 * One step of the way: from `a` to `b`, a cell over, under or beside it; false when the step's time ran out.
 * A step across with the next one on in the same direction is done once the box is inside the way's lane
 * (its middle at most 0.2 aside) and over the cell's middle: no stop in each cell of a straight run.
 */
async function stepTo(ctx: ActionContext, a: Vec3, b: Vec3, next: Vec3 | undefined): Promise<boolean> {
  const { bot } = ctx;
  const blockAt: ShortLookup = (p) => bot.blockAt(p);
  const deadline = Date.now() + STEP_MS;
  const middle = new Vec3(b.x + 0.5, 0, b.z + 0.5);
  // A solid block two over the feet of either cell: the head would press on it unless the feet are low.
  // Across a corner the two cells beside it count too (the box passes under their tops).
  const corner = b.x !== a.x && b.z !== a.z;
  const low = solid(blockAt(a.offset(0, 2, 0))) || solid(blockAt(b.offset(0, 2, 0))) || (corner && (solid(blockAt(a.offset(b.x - a.x, 2, 0))) || solid(blockAt(a.offset(0, 2, b.z - a.z)))));
  const across = b.y === a.y;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const dx = (b.x - a.x) / len;
  const dz = (b.z - a.z) / len;
  const straightOn = !!next && next.y === b.y && next.x - b.x === b.x - a.x && next.z - b.z === b.z - a.z;
  for (;;) {
    throwIfAborted(ctx);
    const p = bot.entity.position;
    if (Date.now() > deadline) return false;
    const off = Math.hypot(middle.x - p.x, middle.z - p.z);
    if (across) {
      const along = (p.x - middle.x) * dx + (p.z - middle.z) * dz;
      const aside = Math.abs((p.x - middle.x) * dz - (p.z - middle.z) * dx);
      if (off <= 0.2 || (straightOn && along >= -0.05 && aside <= 0.2)) return true;
      const tooHigh = low && p.y > b.y + LOW;
      // Hold the depth: jump when sunk a little under the cell's floor (the cell under it is water then: on a floor
      // the box stands), let go when too high, and swim down (shift, enableSwimming) off the ground while the head
      // would press on the block over the way.
      bot.setControlState("jump", p.y < b.y - 0.1);
      bot.setControlState("sneak", tooHigh && !bot.entity.onGround);
      // Aimed at the next cell's middle on a straight run (no slowing down in each), else at this one's.
      const aim = straightOn && next ? new Vec3(next.x + 0.5, 0, next.z + 0.5) : middle;
      if (off > 0.05) await bot.lookAt(new Vec3(aim.x, p.y + 1.62, aim.z), true);
      bot.setControlState("forward", !tooHigh);
    } else {
      // Up or down in the column: centred in it first (off the middle the box reaches under the cell beside's block).
      const done = b.y > a.y ? p.y >= b.y - 0.05 : p.y <= b.y + LOW;
      if (done && off <= 0.2) return true;
      if (off > 0.12) await bot.lookAt(new Vec3(middle.x, p.y + 1.62, middle.z), true);
      bot.setControlState("forward", off > 0.12);
      bot.setControlState("jump", b.y > a.y && !done);
      bot.setControlState("sneak", b.y < a.y && !done && !bot.entity.onGround);
    }
    await sleep(ctx, 50);
  }
}

/** The way passes under a solid block two over the feet on a step across (a lip): where the swim's follower presses its head. */
export function lipOnWay(blockAt: ShortLookup, way: Vec3[]): boolean {
  return way.some((c, i) => i > 0 && way[i - 1].y === c.y && (solid(blockAt(c.offset(0, 2, 0))) || solid(blockAt(way[i - 1].offset(0, 2, 0)))));
}

/** The steps across under a solid block two over the feet (a lip): their indices in the way. */
function lowSteps(blockAt: ShortLookup, way: Vec3[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < way.length; i++) {
    if (way[i - 1].y === way[i].y && (solid(blockAt(way[i].offset(0, 2, 0))) || solid(blockAt(way[i - 1].offset(0, 2, 0))))) out.push(i);
  }
  return out;
}

/**
 * The way ducks under a lip: to a step across under a block two over the feet the box must go down, by a step
 * down before it or by half a block or more from where the feet are (`feetY`). There the swim's
 * follower rises toward its end too early and presses its head on the lip (A). A way across and up only (a box
 * pressed up under a block over the water, an overhang) is the swim's as before: its follower centres the box
 * and rises well there.
 */
export function ducksUnder(blockAt: ShortLookup, way: Vec3[], feetY: number): boolean {
  return lowSteps(blockAt, way).some((k) => way.slice(1, k + 1).some((c, i) => c.y < way[i].y) || feetY > way[k].y + 0.5);
}

/** 6w: a short way to air that ducks under a lip from where the bot is: taken before the swim's plan (A's 4.6 s lost to it). */
export function duckFirst(bot: Bot): boolean {
  const blockAt: ShortLookup = (p) => bot.blockAt(p);
  const way = shortWayToAir(blockAt, bot.entity.position);
  return !!way && way.length >= 2 && ducksUnder(blockAt, way, bot.entity.position.y);
}

/**
 * The short way to air walked (shortWayToAir from where the feet are), then up into the air and held there
 * until the air is back to 15: the words for it, or null when there is no short way or a step failed.
 */
export async function shortAir(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const blockAt: ShortLookup = (p) => bot.blockAt(p);
  const from = bot.entity.position.clone();
  const before = bot.oxygenLevel ?? 0;
  let way = shortWayToAir(blockAt, from);
  if (!way || way.length < 2) return null;
  const first = way;
  stopNavigation(bot);
  try {
    bot.clearControlStates();
    // A step that does not get there (the box caught at a corner): the way planned again from where it is, twice at most.
    for (let plan = 0; ; plan++) {
      let failed = false;
      for (let i = 1; i < way.length; i++) {
        if (!eyesInWater(bot)) break;
        if (!(await stepTo(ctx, way[i - 1], way[i], way[i + 1]))) {
          failed = true;
          break;
        }
      }
      if (!failed || !eyesInWater(bot)) break;
      bot.clearControlStates();
      const again = plan < REPLANS ? shortWayToAir(blockAt, bot.entity.position) : null;
      if (!again || again.length < 2) return null;
      way = again;
    }
    // Up into the air over the last cell, centred, jump held, until the eyes are out.
    const end = way[way.length - 1];
    const deadline = Date.now() + STEP_MS;
    while (eyesInWater(bot) && Date.now() < deadline) {
      throwIfAborted(ctx);
      const p = bot.entity.position;
      const off = Math.hypot(end.x + 0.5 - p.x, end.z + 0.5 - p.z);
      if (off > 0.12) await bot.lookAt(new Vec3(end.x + 0.5, p.y + 1.62, end.z + 0.5), true);
      bot.setControlState("forward", off > 0.12);
      bot.setControlState("jump", true);
      await sleep(ctx, 50);
    }
    if (eyesInWater(bot)) return null;
    // Held with the head out while the air comes back (jump keeps it out in the water).
    bot.setControlState("forward", false);
    const until = Date.now() + 4000;
    while ((bot.oxygenLevel ?? 20) < 15 && Date.now() < until) {
      throwIfAborted(ctx);
      bot.setControlState("jump", holdsWater(bot.blockAt(bot.entity.position.floored()) as Block | null));
      await sleep(ctx, 100);
    }
    return `${lipOnWay(blockAt, first) ? "ducked under the block over the way" : "took the short way"} to the air at (${end.x}, ${end.y + 1}, ${end.z}), ${first.length - 1} cells (${Math.round(bot.entity.position.distanceTo(from))} blocks); the air ${before} to ${bot.oxygenLevel}/20`;
  } finally {
    bot.clearControlStates();
  }
}

/** A short way whose step failed is planned again from where the box is, this many times. */
const REPLANS = 2;

/** 6w: a swim to air whose box is less than this from where it was NO_HEADWAY_MS before... */
const HEADWAY = 0.5;
/**
 * ...the eyes in water all the while, is caught (under a lip, a corner; bobbing there up and down): stopped where it
 * is. Not shorter: a box pressed up under a block at the start is centred in its cell and risen slowly (riseCentred),
 * and with 1.5 s the watch stopped such good swims (6i's a1 and pond, B's ice: their first reactions then used all
 * their 14 s).
 */
const NO_HEADWAY_MS = 3000;

/**
 * Runs a swim to air (the swim's plan, or the way back along the trail) with a watch on it: stopped where
 * it is when the box has made no headway for NO_HEADWAY_MS with the eyes in water, or after `maxMs`; then
 * null, for the caller's next way (A's first air reaction pressed 9.3 s against the lip, its way back the
 * rest of the reaction's 14 s). The caller's own abort goes through as before.
 */
export async function watchedSwim<T>(ctx: ActionContext, maxMs: number, run: (ctx: ActionContext) => Promise<T>): Promise<T | null> {
  const { bot } = ctx;
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  throwIfAborted(ctx);
  ctx.signal.addEventListener("abort", follow, { once: true });
  // Where the box was in the last NO_HEADWAY_MS, while the eyes were in water (out of it the window starts again).
  const seen: Array<{ at: number; p: Vec3 }> = [];
  let caught = false;
  const watch = setInterval(() => {
    const now = Date.now();
    const p = bot.entity.position.clone();
    if (!eyesInWater(bot)) {
      seen.length = 0;
      return;
    }
    seen.push({ at: now, p });
    while (seen.length > 1 && now - seen[1].at >= NO_HEADWAY_MS) seen.shift();
    if (now - seen[0].at >= NO_HEADWAY_MS && p.distanceTo(seen[0].p) < HEADWAY) {
      caught = true;
      stop.abort("caught on the way to air");
    }
  }, 100);
  // The time's limit only while the eyes are in water: a swim held at the surface for its air goes on.
  const ends = Date.now() + maxMs;
  const deadline = setInterval(() => {
    if (Date.now() < ends || !eyesInWater(bot) || stop.signal.aborted) return;
    caught = true;
    stop.abort("the way to air took too long");
  }, 100);
  try {
    return await run({ ...ctx, signal: stop.signal });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    if (caught) return null;
    throw error;
  } finally {
    clearInterval(watch);
    clearInterval(deadline);
    ctx.signal.removeEventListener("abort", follow);
    if (caught) bot.clearControlStates();
  }
}
