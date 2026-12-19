// The dragon's fireball (phase 4p). Measured on the server (fireball.itest.ts, 4p.md):
// - The strafing dragon fires at the player: the fireball starts slow (0.1 a tick) and speeds up by
//   0.1 a tick, the game's acceleration, with 0.95 of its speed kept each tick; from 55 out and 15 up
//   it takes 2.3 s to reach the bot.
// - It bursts on what it hits (the bot, the ground by it) into a cloud of radius 3 that grows 0.13 a
//   second to 7 over 30 s. The cloud first hurts 1 s after the burst (its wait of 20 ticks), then 4
//   every second. A burst on the floor 3 from the bot hurts it; 3.5 and more do not.
// In the runs every g2 hit (8 of 8 in 4o's d4 and 4o2's k1) was one such hit of 4 at a fresh cloud
// at the bot: the breath reflex took it out after the first harm. A player sees the fireball coming
// and steps off its line; and out of a fresh cloud within its first second.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { breathClouds, clearOf, inCloud, type BreathCloud } from "./breath";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { outOfDragonReach, perchedDragonNear } from "./dragon";
import { roundPos, stopNavigation } from "./nav";
import { projectilePerceived } from "./shotSight";

/** A burst this near the bot's middle hurts it (radius 3, the body's half width, a margin). */
export const BURST_REACH = 3.6;
/** The dodge goes until the burst's point is this far off across. */
const CLEAR_ACROSS = 4.2;
/** A fireball is looked at from this near (the game tracks it to 64). */
const WATCH_WITHIN = 64;
const ACCELERATION = 0.1;
const KEEP = 0.95;

const firstSeen = new WeakMap<Bot, Map<number, { t: number; at: Vec3 }>>();

/** Blocks a fireball flies in `ticks` from its start (0.1 a tick, plus 0.1 a tick, 0.95 kept). */
export function flown(ticks: number): number {
  // v(n) = 1.9 (1 - 0.95^n) a tick; the sum to n.
  const terminal = (ACCELERATION * KEEP) / (1 - KEEP);
  return terminal * (ticks - (KEEP * (1 - KEEP ** ticks)) / (1 - KEEP));
}

/** Seconds for a fireball `age` seconds old to fly `distance` more. */
export function secondsToGo(age: number, distance: number): number {
  const n0 = Math.max(0, Math.round(age * 20));
  const start = flown(n0);
  let n = n0;
  while (flown(n) - start < distance && n < n0 + 400) n++;
  return (n - n0) / 20;
}

export interface FireballThreat {
  id: number;
  why: string;
  /** Where it will burst, near the bot (the closest point of its line to the bot's middle). */
  burst: Vec3;
  /** Its line across (unit, horizontal). */
  across: Vec3;
  /** Seconds to the burst, by the measured speeds. */
  eta: number;
}

/** The point of the line from `from` along `dir` (unit) nearest `p`, ahead of it; and the distance. */
export function nearestOnLine(from: Vec3, dir: Vec3, p: Vec3): { point: Vec3; distance: number; along: number } {
  const along = Math.max(0, p.minus(from).dot(dir));
  const point = from.plus(dir.scaled(along));
  return { point, distance: point.distanceTo(p), along };
}

/**
 * A dragon fireball on its way to burst within BURST_REACH of the bot, the soonest, or null. Its way:
 * its velocity when the client has one, else the way it has moved since first seen, else straight at
 * the bot (the strafing dragon fires at the player).
 */
export function fireballComing(bot: Bot): FireballThreat | null {
  if (!bot.entity) return null;
  const now = Date.now();
  let seen = firstSeen.get(bot);
  if (!seen) {
    seen = new Map();
    firstSeen.set(bot, seen);
  }
  const middle = bot.entity.position.offset(0, 0.9, 0);
  let best: FireballThreat | null = null;
  const present = new Set<number>();
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (e.name !== "dragon_fireball" || !e.position) continue;
    present.add(e.id);
    let first = seen.get(e.id);
    if (!first) {
      first = { t: now, at: e.position.clone() };
      seen.set(e.id, first);
    }
    const distance = e.position.distanceTo(middle);
    if (distance > WATCH_WITHIN) continue;
    // 20c4 (shotSight.ts shotSightKnobs.dragon): in the vanilla profile only a fireball seen (its shot heard: the reflexes' turn).
    if (!projectilePerceived(bot, e, now)) continue;
    const v = e.velocity ?? new Vec3(0, 0, 0);
    const moved = e.position.minus(first.at);
    // (A copy: vec3's normalize changes the vector itself, and this one is the entity's.)
    const dir = v.norm() > 0.01 ? v.clone().normalize() : moved.norm() > 0.5 ? moved.normalize() : middle.minus(e.position).normalize();
    const near = nearestOnLine(e.position, dir, middle);
    if (near.distance > BURST_REACH || near.along <= 0) continue;
    const eta = secondsToGo((now - first.t) / 1000, near.along);
    const across = new Vec3(dir.x, 0, dir.z);
    const flat = across.norm() > 0.05 ? across.normalize() : new Vec3(1, 0, 0);
    const threat: FireballThreat = { id: e.id, burst: near.point, across: flat, eta, why: `a dragon fireball ${Math.round(distance)} blocks away coming at the bot (its burst in about ${eta.toFixed(1)} s, ${near.distance.toFixed(1)} from the bot)` };
    if (!best || threat.eta < best.eta) best = threat;
  }
  for (const id of seen.keys()) if (!present.has(id)) seen.delete(id);
  // Nowhere to step to (on a pillar's top, or every cell aside in the sitting dragon's reach, the bot
  // at its head): no dodge, and the program (a swing at the head) is not cut for nothing. The reach
  // reflex decides at the head.
  if (best && stepAsideCells(bot, best.burst, CLEAR_ACROSS, best.across).length === 0) return null;
  return best;
}

const BURNING = new Set(["fire", "soul_fire", "lava", "magma_block"]);

/**
 * Cells to step to, out of `reach` across from `away` (a burst's point, a fresh cloud's middle):
 * standing places (ground under, room for the body, no fire) reached by a straight walk over
 * standing places at most a block up or down, never over the edge of the ground; out of every
 * cloud and of the sitting dragon's reach. Nearest first, those off the fireball's line first.
 */
export function stepAsideCells(bot: Bot, away: Vec3Like, reach: number, line: Vec3 | null, clouds: BreathCloud[] = breathClouds(bot), options: { levelAndWide?: boolean } = {}): Vec3[] {
  const p = bot.entity.position;
  const feet = p.floored();
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const open = (c: Vec3): boolean => {
    const b = bot.blockAt(c);
    // Not the exit portal's own blocks (no box, but a step into them is the way home).
    return !!b && b.boundingBox === "empty" && !BURNING.has(b.name) && b.name !== "water" && b.name !== "end_portal";
  };
  // A block up, or down by up to 3 (a step off the portal's rim: a player drops 3 unhurt; 4p, p5-g2:
  // at the rim no way aside was a block up or down, so no dodge, and the fireball burst at the bot).
  const stand = (c: Vec3): Vec3 | null => {
    for (const dy of [0, 1, -1, -2, -3]) {
      const q = c.offset(0, dy, 0);
      // Down: the whole way down open, from the head's height at the step off.
      let way = true;
      for (let y = dy; y < 0 && way; y++) way = open(c.offset(0, y + 2, 0));
      if (way && open(q) && open(q.offset(0, 1, 0)) && solid(q.offset(0, -1, 0)) && !BURNING.has(bot.blockAt(q.offset(0, -1, 0))?.name ?? "")) return q;
    }
    return null;
  };
  const dragon = perchedDragonNear(bot);
  // The way there keeps out of the clouds the bot is not in (p7-g2: a dodge's straight way ran
  // through a lingering cloud's edge); a cloud it is in it walks out of.
  const others = clouds.filter((cl) => !inCloud(cl, p, 0));
  const out: Array<{ cell: Vec3; cost: number }> = [];
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8;
    const dir = new Vec3(Math.cos(a), 0, Math.sin(a));
    // A straight walk out: each block of it a standing place a block from the last.
    let last = feet;
    let ok = true;
    let found: Vec3 | null = null;
    for (let s = 1; s <= Math.ceil(reach + 3); s++) {
      const c = stand(new Vec3(Math.floor(p.x + dir.x * s), last.y, Math.floor(p.z + dir.z * s)));
      if (!c || c.y - last.y > 1 || last.y - c.y > 3 || others.some((cl) => inCloud(cl, c.offset(0.5, 0, 0.5), 1))) {
        ok = false;
        break;
      }
      // Only on level, open ground (the fresh-cloud exit): no slope, no bridge or tower top with
      // nothing to each side; there the breath reflex's own search knows the better way (4p: the
      // survival tests of 4e to 4k on slopes, bridges and tower tops).
      const side = (sign: number): number | undefined => stand(c.offset(Math.round(-dir.z * sign), 0, Math.round(dir.x * sign)))?.y;
      if (options.levelAndWide && (c.y !== feet.y || side(1) !== c.y || side(-1) !== c.y)) {
        ok = false;
        break;
      }
      last = c;
      if (Math.hypot(c.x + 0.5 - away.x, c.z + 0.5 - away.z) >= reach) {
        found = c;
        break;
      }
    }
    if (!ok || !found) continue;
    if (!clouds.every((cl) => clearOf(cl, found!, 3))) continue;
    if (dragon && !outOfDragonReach(dragon, found.offset(0.5, 0, 0.5))) continue;
    const walk = Math.hypot(found.x + 0.5 - p.x, found.z + 0.5 - p.z);
    // Off the line: along it the next fireball, or this one's burst spread, follows.
    const along = line ? Math.abs(dir.dot(line)) : 0;
    // Level ways first: a way down or up is slower (4p: out of a cloud at the waiting spot 2 down
    // towards the portal's rim took 1.13 to 1.15 s, on the level 0.66 to 0.71).
    out.push({ cell: found, cost: walk + along * 2 + Math.abs(found.y - feet.y) * 1.5 });
  }
  return out.sort((x, y) => x.cost - y.cost).map((x) => x.cell);
}

/**
 * 22d2 (docs/phases/22d2.md; 22d's open point 6, a dodge ending under a cloud on higher ground): `underCloud`
 * (SPRINT_UNDER_CLOUD): the sprint's first jump on the level (sprintTo) is not made where it lifts the body into the reach of a
 * cloud the feet are out of (jumpIntoCloud): a cloud lying 2 or 3 above the feet (on a step, up a slope) reaches the box of a
 * jumping bot, though clearOf counts a cell 2 under it as clear. 22d's drill, eval F run 4 at 211.6 s: a row of dodges had left
 * the bot at (9.6, 61, -6.8), 2 under a fireball's cloud on the slope at 63 (radius 4, 3.2 across), and the next dodge's first
 * step jumped, feet 61.4: a hurt of 4. A step up still jumps (the way's cells are weighed for the clouds, stepAsideCells). Off:
 * the line's (the first step jumps on the level).
 */
export const sprintKnobs = {
  underCloud: (process.env.SPRINT_UNDER_CLOUD ?? "on").trim().toLowerCase() !== "off"
};

/** The feet at a jump's top this much over the ground (vanilla's jump: 1.25). */
const JUMP_RISE = 1.25;

/** 22d2 (sprintKnobs.underCloud): a jump from feet at `p` lifts the body into the reach of a cloud the feet are out of. Pure. */
export function jumpIntoCloud(clouds: readonly BreathCloud[], p: Vec3Like): boolean {
  return clouds.some((c) => !inCloud(c, p) && inCloud(c, { x: p.x, y: p.y + JUMP_RISE, z: p.z }));
}

/** When a sprint first moved the bot (for the exit's timing). */
export interface SprintTiming {
  startedAt: number;
  movedAt: number | null;
  doneAt: number | null;
}

/** 21g2: where and when a sprint last moved 0.1 or more across. */
export interface SprintStill {
  at: number;
  x: number;
  z: number;
}

/**
 * 21g2 (sprintTo's `stallMs`): the sprint has not moved 0.1 across for `ms` on the ground: it runs against a block's corner
 * (the drill's fix on z21a's island laid 4 higher, run 3 at 483.4 s and 496.6 s: a near way out of the breath straight at a
 * cell a block down, the bot at its corner 1.1 from its middle for the sprint's whole 2 s, hurt in the cloud). Moves `still` on.
 */
export function sprintStalled(still: SprintStill, x: number, z: number, onGround: boolean, now: number, ms: number): boolean {
  if (Math.hypot(x - still.x, z - still.z) >= 0.1) {
    still.at = now;
    still.x = x;
    still.z = z;
    return false;
  }
  return onGround && now - still.at >= ms;
}

/**
 * A straight sprint to the cell (looks under the gaze guard, as every look of the bot), until `done`
 * or the time. The first step jumps when the ground is level: a sprint-jump gains speed sooner than a
 * sprint from standing (the exit from a fresh cloud has under a second); 22d2: not into a cloud's reach
 * over the bot (sprintKnobs.underCloud). With `stallMs` (21g2, the near
 * ways out of the sitting dragon's breath) it ends once it has stood that long on the ground (`sprintStalled`).
 */
export async function sprintTo(ctx: ActionContext, cell: Vec3, done: () => boolean, ms: number, timing?: SprintTiming, stallMs = 0): Promise<boolean> {
  const { bot } = ctx;
  stopNavigation(bot);
  bot.clearControlStates();
  const deadline = Date.now() + ms;
  const start = bot.entity.position.clone();
  const still: SprintStill = { at: Date.now(), x: start.x, z: start.z };
  // No jump by the sitting dragon: a jump there takes the head into its reach (p7-g2: the sprint out
  // of its breath jumped at the head, the dragon hit the bot, and the reach reflex cut the fight).
  let first = !perchedDragonNear(bot);
  try {
    while (Date.now() < deadline) {
      throwIfAborted(ctx);
      if (timing && timing.movedAt === null && bot.entity.position.distanceTo(start) > 0.1) timing.movedAt = Date.now();
      if (done()) {
        if (timing) timing.doneAt = Date.now();
        return true;
      }
      const p = bot.entity.position;
      if (stallMs > 0 && sprintStalled(still, p.x, p.z, bot.entity.onGround, Date.now(), stallMs)) return done();
      const dx = cell.x + 0.5 - p.x;
      const dz = cell.z + 0.5 - p.z;
      if (Math.hypot(dx, dz) < 0.3) return done();
      await bot.look(Math.atan2(-dx, -dz), 0, true);
      bot.setControlState("sprint", true);
      bot.setControlState("forward", true);
      // 22d2 (sprintKnobs.underCloud): the first step's jump not into the reach of a cloud lying over the bot.
      const leap = first && Math.abs(cell.y - p.y) < 0.5 && !(sprintKnobs.underCloud && jumpIntoCloud(breathClouds(bot), p));
      bot.setControlState("jump", bot.entity.onGround && (cell.y > p.y + 0.5 || leap));
      first = false;
      // A physics tick, not a fixed wait: the controls are read every tick (at most 100 ms, should
      // the physics stop).
      await Promise.race([new Promise<void>((resolve) => bot.once("physicsTick", () => resolve())), sleep(ctx, 100)]);
    }
    return done();
  } finally {
    bot.clearControlStates();
  }
}

/** The reflex: off the fireball's line, out of its burst's reach, before it bursts. */
export async function dodgeFireball(ctx: ActionContext, threat: FireballThreat): Promise<string> {
  const { bot } = ctx;
  const from = bot.entity.position.clone();
  const burst = threat.burst;
  const cells = stepAsideCells(bot, burst, CLEAR_ACROSS, threat.across);
  if (cells.length === 0) return "no room to step aside (no standing place out of its reach, the clouds' and the dragon's)";
  const clear = (): boolean => Math.hypot(bot.entity.position.x - burst.x, bot.entity.position.z - burst.z) >= CLEAR_ACROSS;
  await sprintTo(ctx, cells[0], clear, Math.max(1200, threat.eta * 1000 + 600));
  const moved = Math.round(Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z) * 10) / 10;
  const at = roundPos(bot.entity.position);
  // Out of its reach (3.6) is what counts; the walk aims at 4.2 for room, and a cell's middle reached
  // a little short of that was told as "not out" before (4p's first six runs: 27 of 46 dodges, none hurt by a burst).
  const off = Math.round(Math.hypot(bot.entity.position.x - burst.x, bot.entity.position.z - burst.z) * 10) / 10;
  return off >= BURST_REACH ? `stepped ${moved} aside to (${at.x}, ${at.y}, ${at.z}), ${off} across from where it bursts, out of its reach` : `stepped ${moved} aside, ${off} across from where it bursts: not out of its reach in time`;
}

/** Out of a fresh cloud by the shortest way: straight out from its middle, before its first harm a second after the burst. */
export async function outOfFreshCloud(ctx: ActionContext, cloud: BreathCloud, ageAtStart: number | null = null): Promise<string | null> {
  const { bot } = ctx;
  const timing: SprintTiming = { startedAt: Date.now(), movedAt: null, doneAt: null };
  const reach = cloud.radius + 0.9;
  const cells = stepAsideCells(bot, cloud.position, reach, null, breathClouds(bot), { levelAndWide: true }).filter((c) => {
    // The shortest way out: within a little of straight out from the middle.
    const out = new Vec3(bot.entity.position.x - cloud.position.x, 0, bot.entity.position.z - cloud.position.z);
    const to = new Vec3(c.x + 0.5 - bot.entity.position.x, 0, c.z + 0.5 - bot.entity.position.z);
    return out.norm() < 0.3 || to.norm() < 0.1 || out.normalize().dot(to.normalize()) > 0.3;
  });
  if (cells.length === 0) return null;
  // Out of harm's reach (its radius and the body's half width) is the moment that counts; on to the
  // radius and 0.9 for room.
  let harmFreeAt: number | null = null;
  const done = (): boolean => {
    const across = Math.hypot(bot.entity.position.x - cloud.position.x, bot.entity.position.z - cloud.position.z);
    if (harmFreeAt === null && across > cloud.radius + 0.3) harmFreeAt = Date.now();
    return across >= reach;
  };
  const from = bot.entity.position.clone();
  if (!(await sprintTo(ctx, cells[0], done, 1500, timing))) return null;
  const rel = (t: number | null): string => (t === null ? "?" : `${t - timing.startedAt}`);
  const age = ageAtStart === null ? "" : `the cloud ${ageAtStart} ms old at the start, `;
  return `out of the fresh cloud straight away, ${Math.round(bot.entity.position.distanceTo(from) * 10) / 10} from where it burst by the bot (${age}moving after ${rel(timing.movedAt)} ms, out of its reach after ${rel(harmFreeAt)} ms)`;
}

/** For the tests. */
export function forgetFireballs(bot: Bot): void {
  firstSeen.delete(bot);
}
