// Round 10c, the owner's word (2026-11-25, translated): "the agent should always be allowed to jump
// anywhere when it surely makes the jump, a gap one block wide above all. And it has the water placement reflex should it
// fall. There should really be no limit that forbids it to jump; is there such a thing? At least simple jumps it should
// always be allowed to make; when it is being attacked by something that can hit it in flight it should not make long
// jumps if that cancels the movement, but otherwise it may jump." And: "cover it with tests, above all at the points where
// it could fail: jumps at edges where it could catch sideways on a block, jumps while it is shot at, jumps with dangerous
// mobs at the landing: there it should not jump; nor difficult jumps while it is shot at."
//
// The limits there were (docs/phases/10c.md): no parkour at all in the Nether (3b, a blanket rule written before any of the
// lava protections), none in the fights' own moves (combat, the witch's chase, the bow's step), and 9z's gap jump only over
// a column the health outlives with 7b's margin. What decides a jump here is the body's physics (prismarine-physics, the
// plugin's walk emulated: the round's lab, testing/jumpLab.ts):
//
// - A SIMPLE jump is the plugin's parkour over a gap one wide (its landing two along the axis), to the same level, one
//   down or one up. It lands from every take-off the plugin makes with the keys as it holds them; from a stand or a turn
//   also with every key let go in the air; a hit's push (0.4, vanilla's knock-back in the air) from the side or from behind
//   at any tick of its flight leaves it on the far side, from the front only late in the flight (1 tick of 10). So it is
//   allowed everywhere, at any depth, over lava too, in fights too.
// - A LONG jump is one over a gap of 2 or 3. It lands only with the keys held to the end: let go in the air it falls short
//   from every take-off, and a hit's push from the side in the first 5 ticks or from the front late puts it into the gap
//   (5 to 8 of 10). So: never over a column down to lava (as before), never in a fight's own moves, never while something
//   can hit the bot in flight, and not in the Nether (the planner's search there with them ran out of its time on a
//   fortress's hard plan; a miss there is mostly deadly and no water bucket helps: jumpKnobs.netherLong).
//
// While something can hit the bot in flight NOW (an arrow or a fireball coming, a bow drawn at it, a blaze's burst near,
// a ghast charging, a hostile at hand), a simple jump over a drop the health does not outlive with 7b's margin, or over
// lava, waits on the rim for the shot to pass (a skeleton's next arrow is a draw of 20 ticks away once one has struck; the
// jump's flight is about 12). A jump whose landing has a hostile at or next to it is not taken at all.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";

import { columnDrop, unsafeDrop } from "./fightEdge";
import { supportingCell } from "./nav";
import { nearbyEntities } from "./observe";
import { chargeAge, charging, drawingAt, endGuard, guardUp, incomingProjectile } from "./shield";
import { entityInSight } from "./sight";
import { drawSeen } from "./shotSight";
import { useSlowKnobs, usingItem } from "./useSlow";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;
type Node = { x: number; y: number; z: number };

/** A simple jump's landing is this far along its axis from the take-off (a gap of 1). */
export const SIMPLE_JUMP_LENGTH = 2;

function knob(raw: string | undefined, otherwise: number): number {
  const v = Number((raw ?? "").trim());
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(v) ? v : otherwise;
}

/**
 * 10c's knobs (the environment's, else the round's choice; docs/phases/10c.md section 7): `netherLong`, long jumps in the
 * Nether at all (off: the planner's search there with them visited twice the nodes on the bisect fortress's hard plan, and
 * from its side start ran out of 240 s; a long jump lands only with the keys held to the end, over ground where a miss is
 * mostly deadly and no water bucket helps); for measuring, `lengthCost`, added to a parkour move's cost for each block
 * along its axis past the first (the plugin's own cost is 1 for any length), and `deadlyCost`, added to a jump over a
 * deadly gap.
 */
export const jumpKnobs = {
  netherLong: (process.env.JUMPS10C_NETHER_LONG ?? "off").trim().toLowerCase() === "on",
  lengthCost: knob(process.env.JUMPS10C_LENGTH_COST, 0),
  deadlyCost: knob(process.env.JUMPS10C_DEADLY_COST, 0)
};

/** How far along its axis the plugin's parkour landing is from the take-off: 2 (a gap of 1) to 4 (a gap of 3). */
export function jumpLength(node: Node, landing: Node): number {
  return Math.max(Math.abs(landing.x - node.x), Math.abs(landing.z - node.z));
}

/** 10c: a simple jump (the owner's "simple jumps"): over a gap one wide, to the same level, one down or one up. */
export function simpleJump(node: Node, landing: Node): boolean {
  return jumpLength(node, landing) === SIMPLE_JUMP_LENGTH && Math.abs(landing.y - node.y) <= 1;
}

/** The cells of a jump's gap at the take-off's feet level (d = 1 .. length - 1 along its axis). */
export function gapCells(node: Node, landing: Node): Vec3[] {
  const length = jumpLength(node, landing);
  const dx = Math.sign(landing.x - node.x);
  const dz = Math.sign(landing.z - node.z);
  const cells: Vec3[] = [];
  for (let d = 1; d < length; d++) cells.push(new Vec3(node.x + dx * d, node.y, node.z + dz * d));
  return cells;
}

const BURNING = new Set(["lava", "fire", "soul_fire"]);

/**
 * 10c: lava or fire in a jump's gap at a height the body passes (from the higher of the take-off's and the landing's feet
 * down to the lower one's): a jump down beside a lava channel at its landing's level would bring the box down into it.
 * A jump over lava lower than that is a jump over a column down to lava (simpleJump: allowed).
 */
export function burningInTheGap(blockAt: BlockLookup, node: Node, landing: Node): boolean {
  const top = Math.max(node.y, landing.y) + 1;
  const low = Math.min(node.y, landing.y);
  for (const cell of gapCells(node, landing)) {
    for (let y = top; y >= low; y--) if (BURNING.has(blockAt(new Vec3(cell.x, y, cell.z))?.name ?? "")) return true;
  }
  return false;
}

/**
 * 11e: a jump's landing one deep with lava past it: the cell past the landing along the jump's axis open at the landing's
 * level and its head's, and `deadly` (the planner's own column rule, nav.ts lavaNeverCost: down to lava or fire before a
 * floor) there. Over a gap down to lava such a landing has lava on both sides along the jump: a jump short of it or past
 * it ends in lava. z10t-s6 (2aefbe7, 193.7 min): a basalt delta's one-wide gap at z -1927 over a lava cell, its south
 * side a strip one deep with a hole down to lava past it; the plan (in danger: a magma cube near) turned back south over
 * the gap onto the strip, the plan was replaced 3 ticks into the flight, the keys turned to its first node north-east, and
 * the body came down in the gap's lava at (-594.4, 51.6, -1926.3) (the round's lab, the same place); with the keys held
 * the jump came down at the strip's far edge.
 */
export function landingBetweenLava(blockAt: BlockLookup, node: Node, landing: Node, deadly: (cell: Vec3) => boolean): boolean {
  const dx = Math.sign(landing.x - node.x);
  const dz = Math.sign(landing.z - node.z);
  const past = new Vec3(landing.x + dx, landing.y, landing.z + dz);
  if (blockAt(past)?.boundingBox === "block" || blockAt(past.offset(0, 1, 0))?.boundingBox === "block") return false;
  return deadly(past);
}

// ---- what can hit the bot in a jump's flight -----------------------------------------------------------------------

/** A threat seen within this long counts the bot as under fire for the plan (a skeleton shoots every 3 s on easy). */
export const FIRE_MEMORY_MS = 5000;
/** A hostile this near can strike the bot in a jump's flight (12 ticks: a zombie walks 2.8 in them, its blow reaches 1.4). */
export const MELEE_NEAR = 4;
/** A hostile this near a jump's landing (across, from its middle; within 2 up or down) stands at or next to it. */
export const LANDING_NEAR = 2.5;
/** A blaze charging in sight this near; its burst is 3 s after the charge began (the game's blaze: 60 ticks). */
export const BLAZE_NEAR = 24;
/** A blaze's charge this old or more (or of unknown age) has its burst within a jump's flight and the fireball's way. */
export const BLAZE_SOON_MS = 1800;
/** A ghast charging in sight this near (the game's ghast shoots within 64, 10 ticks after the flag). */
export const GHAST_NEAR = 64;
/** The watch is looked at again after this long (the planner asks it for every jump it weighs: a plan begun just after a mob came sees it). */
const WATCH_MS = 50;
/** Hostiles this near the bot are kept for the planner's landings. */
const HOSTILE_LOOK = 32;

/**
 * 10c: a shot that can hit the bot in a jump's flight now, or null: a projectile coming at it (an arrow, a fireball, a
 * trident: shield.ts incomingProjectile), a bow drawn or a crossbow charged at it (drawingAt), a blaze in sight within
 * BLAZE_NEAR whose burst is near (its charge BLAZE_SOON_MS old), a ghast charging in sight within GHAST_NEAR.
 */
export function shotNow(bot: Bot): string | null {
  if (!bot.entity?.position || !bot.entities) return null;
  const arrow = incomingProjectile(bot);
  if (arrow) return `${arrow.name ?? "a projectile"} coming at it`;
  const drawn = drawingAt(bot);
  if (drawn) return `a ${drawn.name} drawing at it`;
  const here = bot.entity.position;
  const now = Date.now();
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (!e?.position || e === bot.entity) continue;
    if (e.name === "blaze" && charging(e)) {
      const d = e.position.distanceTo(here);
      const age = chargeAge(bot, e.id, now);
      // 20c4 (shotSight.ts shotSightKnobs.draws): in the vanilla profile a charge only from a shooter in the view.
      if (d <= BLAZE_NEAR && (age === null || age >= BLAZE_SOON_MS) && entityInSight(bot, e, undefined, BLAZE_NEAR + 2) && drawSeen(bot, e, now)) return `a blaze charging ${d.toFixed(0)} off`;
    } else if (e.name === "ghast" && (e as unknown as { metadata?: unknown[] }).metadata?.[16] === true) {
      const d = e.position.distanceTo(here);
      if (d <= GHAST_NEAR && entityInSight(bot, e, undefined, GHAST_NEAR + 2) && drawSeen(bot, e, now)) return `a ghast charging ${d.toFixed(0)} off`;
    }
  }
  return null;
}

/**
 * 10c: what can hit the bot in a jump's flight now, or null: a shot (shotNow), or a hostile within MELEE_NEAR (its blow's
 * knock-back). The plan's rule (no long jump) reads both; the take-off's wait over a deadly gap the shots alone: a melee
 * mob on the take-off's side strikes the bot on the rim as well (better away), one at the landing is the landing's rule.
 */
export function threatNow(bot: Bot): string | null {
  return shotNow(bot) ?? meleeNow(bot);
}

/** 10c: a hostile within MELEE_NEAR of the bot (its blow's knock-back in a jump's flight), or null. */
function meleeNow(bot: Bot): string | null {
  if (!bot.entity?.position || !bot.entities) return null;
  const near = nearbyEntities(bot, { maxDistance: MELEE_NEAR, kind: "hostile" })[0];
  return near ? `a ${near.name} ${near.distance.toFixed(1)} off` : null;
}

export interface JumpWatchState {
  /** What can hit the bot in flight now (as of `at`), or null. */
  now: string | null;
  /** Of it, a shot (shotNow), or null. */
  shot: string | null;
  /** The last such threat and when it was seen (epoch ms). */
  last: { why: string; at: number } | null;
  /** The hostiles within HOSTILE_LOOK (for the landings). */
  hostiles: Array<{ name: string; x: number; y: number; z: number }>;
  at: number;
}

const watches = new WeakMap<Bot, JumpWatchState>();

/** 10c: looks again (the threat now, the hostiles about); the nav tick calls it every few ticks, the planner when it is old. */
export function updateJumpWatch(bot: Bot, at = Date.now()): JumpWatchState {
  const state = watches.get(bot) ?? { now: null, shot: null, last: null, hostiles: [], at: 0 };
  let now: string | null = null;
  let shot: string | null = null;
  let hostiles: JumpWatchState["hostiles"] = [];
  try {
    shot = shotNow(bot);
    now = shot ?? meleeNow(bot);
    if (bot.entity?.position && bot.entities) hostiles = nearbyEntities(bot, { maxDistance: HOSTILE_LOOK, kind: "hostile" }).map((h) => ({ name: h.name, x: h.position.x, y: h.position.y, z: h.position.z }));
  } catch {
    // A bot of the tests with less than the reflexes read: nothing seen.
  }
  state.now = now;
  state.shot = shot;
  if (now) state.last = { why: now, at };
  state.hostiles = hostiles;
  state.at = at;
  watches.set(bot, state);
  return state;
}

/** 10c: the watch as last looked at, looked at again when older than WATCH_MS. */
export function jumpWatch(bot: Bot, at = Date.now()): JumpWatchState {
  const state = watches.get(bot);
  return state && at - state.at < WATCH_MS ? state : updateJumpWatch(bot, at);
}

/** 10c: why the bot counts as under fire for the plan (a threat within FIRE_MEMORY_MS), or null. */
export function underFire(bot: Bot, at = Date.now()): string | null {
  const last = jumpWatch(bot, at).last;
  return last && at - last.at < FIRE_MEMORY_MS ? last.why : null;
}

/** 10c: a hostile at or next to the landing cell `landing` (its feet cell), from the watch's list: its name, else null. */
export function hostileAtLanding(hostiles: JumpWatchState["hostiles"], landing: Node): string | null {
  for (const h of hostiles) {
    if (Math.abs(h.y - landing.y) > 2) continue;
    if (Math.hypot(h.x - (landing.x + 0.5), h.z - (landing.z + 0.5)) <= LANDING_NEAR) return h.name;
  }
  return null;
}

// ---- the planner's rule (nav.ts keepOffLavaAndFire wraps the plugin's parkour with it) -------------------------------

/** What a Movements copy may jump (an own property, kept by the copies): "simple" for the fights' own moves. */
export type JumpLimit = "simple";

/** 10c: a fight's moves take simple jumps only (combat.ts, witch.ts, archery.ts; 9z's chase with them). */
export function simpleJumpsOnly<M extends object>(movements: M, usual: { allowParkour?: boolean }): M {
  const m = movements as M & { allowParkour: boolean; jumpLimit?: JumpLimit };
  m.allowParkour = usual.allowParkour !== false;
  m.jumpLimit = "simple";
  return m;
}

/**
 * 12k: the long jumps left out of `movements`' plans (the fights' limit, simpleJumpsOnly's) until the function returned is
 * called, its own limit then as it was: a walk whose planned long jump the lava guard held at its take-off (it does not
 * land) is planned again without it (nav.ts runGoal), not the same plan with the same jump again.
 */
export function leaveLongJumpsOut<M extends object>(movements: M): () => void {
  const m = movements as M & { jumpLimit?: JumpLimit };
  const had = Object.prototype.hasOwnProperty.call(m, "jumpLimit");
  const was = m.jumpLimit;
  m.jumpLimit = "simple";
  return () => {
    if (had) m.jumpLimit = was;
    else delete m.jumpLimit;
  };
}

export interface JumpAsk {
  node: Node;
  landing: Node;
  /** The movements' limit ("simple" in a fight). */
  limit?: JumpLimit;
  /** Why the bot is under fire (underFire), or null. */
  fire: string | null;
  hostiles: JumpWatchState["hostiles"];
}

/**
 * 10c: why the plan may not take the plugin's parkour jump from `node` to `landing` by these rules, or null: a long jump
 * in a fight's own moves or under fire, a jump with a hostile at its landing. (The lava rules are nav.ts's wrapper's:
 * burningInTheGap for every jump, a column down to lava under a long jump's gap; the landing cell's step rules.)
 */
export function jumpRefusal(ask: JumpAsk): string | null {
  const simple = simpleJump(ask.node, ask.landing);
  if (!simple && ask.limit === "simple") return "a long jump in a fight's moves";
  if (!simple && ask.fire) return `a long jump under fire (${ask.fire})`;
  const mob = hostileAtLanding(ask.hostiles, ask.landing);
  if (mob) return `a ${mob} at the landing`;
  return null;
}

// ---- the plan the plugin follows ----------------------------------------------------------------------------------

export type PathNode = Node & { parkour?: boolean };
const plans = new WeakMap<Bot, PathNode[]>();
const tapped = new WeakSet<Bot>();

/**
 * 10c: the plugin's path as it follows it (the array it emits with path_update is the one it walks, shifting its nodes
 * as it reaches them; a reset, a stop or the goal reached empties ours). Once per bot.
 */
export function tapPlan(bot: Bot): void {
  if (tapped.has(bot)) return;
  tapped.add(bot);
  const events = bot as unknown as { on(event: string, fn: (...args: unknown[]) => void): void };
  events.on("path_update", (...args: unknown[]) => {
    const path = (args[0] as { path?: PathNode[] } | undefined)?.path;
    plans.set(bot, Array.isArray(path) ? path : []);
  });
  for (const ended of ["path_reset", "path_stop", "goal_reached"]) events.on(ended, () => plans.set(bot, []));
}

/** 10c: the plugin's path left to walk (its next node first), [] when none or not tapped. */
export function livePath(bot: Bot): PathNode[] {
  return plans.get(bot) ?? [];
}

/** A path node (the plugin's, a position on top of its block) as its feet cell. */
function cellOf(n: Node): Vec3 {
  return new Vec3(Math.floor(n.x), Math.floor(n.y + 0.01), Math.floor(n.z));
}

export interface PlannedJump {
  /** The take-off's feet cell and the landing's. */
  from: Vec3;
  to: Vec3;
  simple: boolean;
  /** The landing is the plugin's next node (the jump is the next move), not the one after. */
  next: boolean;
}

/**
 * 10c: the parkour jump the plugin's path makes next: its next node a parkour landing (the take-off the bot's own cell),
 * or the node after it (the take-off the next node). Null when neither is.
 */
export function plannedJump(bot: Bot): PlannedJump | null {
  const path = livePath(bot);
  const p = bot.entity?.position;
  if (!p || path.length === 0) return null;
  const jump = (from: Vec3, to: Vec3, next: boolean): PlannedJump | null => {
    // Along an axis, over a gap: else not this jump's take-off (the bot already on or by the landing, or in the gap).
    if ((from.x !== to.x && from.z !== to.z) || jumpLength(from, to) < SIMPLE_JUMP_LENGTH) return null;
    return { from, to, simple: simpleJump(from, to), next };
  };
  if (path[0].parkour) {
    // The cell of the block the body stands on: held at the rim, its middle can be over the gap's cell already.
    const stand = supportingCell((q) => bot.blockAt(q), p) ?? new Vec3(Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z));
    return jump(stand, cellOf(path[0]), true);
  }
  if (path.length > 1 && path[1].parkour) return jump(cellOf(path[0]), cellOf(path[1]), false);
  return null;
}

/**
 * 12k: the plan's next jump as the lava guard weighs its take-off (nav.ts setupNavigation's jumpPlanned; lavaGuard.ts
 * decide): a simple one always (10c); a long one only where the jumps' rules let it be taken now (10c, the owner's word: no
 * long jump while something can hit the bot in flight, `fire` underFire's; none in a fight's moves, `limit` "simple"), its
 * flight then held to its landing by the guard as the simple one's. Else none: its take-off judged by its let-go.
 */
export function guardJumpKind(jump: Pick<PlannedJump, "simple"> | null, fire: string | null, limit?: JumpLimit): "simple" | "long" | null {
  if (!jump) return null;
  if (jump.simple) return "simple";
  return fire || limit === "simple" ? null : "long";
}

/** 10c: the columns (x,z) of the gap of the simple jump the plugin's path makes next (for the rim guard), empty when none. */
export function plannedSimpleGap(bot: Bot): Set<string> {
  const jump = plannedJump(bot);
  if (!jump?.simple) return new Set();
  return new Set(gapCells(jump.from, jump.to).map((c) => `${c.x},${c.z}`));
}

/**
 * 10c: the columns a hit in a simple jump's flight could put the bot into: its gap and the cells either side of the gap and
 * of the landing (a push of 0.4 across moves the body about two blocks in the flight's ticks left).
 */
export function flightColumns(from: Node, to: Node): Vec3[] {
  const dx = Math.sign(to.x - from.x);
  const dz = Math.sign(to.z - from.z);
  const out: Vec3[] = [];
  const length = jumpLength(from, to);
  for (let d = 1; d <= length; d++) {
    for (const s of [-1, 0, 1]) {
      if (d === length && s === 0) continue;
      out.push(new Vec3(from.x + dx * d + dz * s, from.y, from.z + dz * d + dx * s));
    }
  }
  return out;
}

/**
 * 10c: whether a hit in a jump's flight could put the bot into a drop its health does not outlive with 7b's margin
 * (fightEdge.ts unsafeDrop), or into lava or fire (columnDrop counts it as the deepest): a column of flightColumns with no
 * floor at the take-off's level that is that deep.
 */
export function deadlyUnderTheFlight(blockAt: BlockLookup, from: Node, to: Node, health: number): string | null {
  const limit = unsafeDrop(health);
  for (const c of flightColumns(from, to)) {
    const drop = columnDrop(blockAt, c.x, from.y - 1, c.z);
    if (drop >= limit) return `${drop >= 21 ? "a deadly drop or lava" : `a drop of ${drop}`} at ${c.x},${c.z}`;
  }
  return null;
}

// ---- the take-off (setupNavigation's tick, after the step guard) -------------------------------------------------

/** 10c: a take-off held for want of a new plan asks the plugin for one at most this often. */
const REPLAN_MS = 1000;

function letGoOfTheJump(bot: Bot): void {
  bot.setControlState("jump", false);
  (bot as unknown as { jumpQueued?: boolean }).jumpQueued = false;
}

/**
 * 10c: the take-off of the plugin's parkour jump, every tick, on the ground with the jump key or forward down in its walk (its
 * next node the landing: over a gap of one the plugin often runs over at a sprint, its own check reaching the landing with
 * no jump): held (forward, sprint and the jump let go for this tick; the drift's hold keeps the rim) when
 * - it is a long jump and the bot is under fire (the plan made before the fire) or in a fight's moves: and a new plan is
 *   asked for (the plugin's setMovements: its goal kept);
 * - a hostile stands at or next to its landing: a new plan too;
 * - a shot can hit the bot in its flight now (shotNow) and a hit could put it into a drop the health does not outlive or
 *   lava (deadlyUnderTheFlight): it waits on the rim until the shot has passed (no new plan: the jump is the way);
 * - 15l: an item is in use beside the walk (useSlow.ts): at a fifth of the pace the run-up and the flight's keys leave any
 *   parkour jump short (a gap of one too). The guard's shield beside the walk (shield.ts guardStep, raised to a shot) comes
 *   down for the jump, as a player lowers it to jump, and the jump goes by 10c's rules above (a simple jump under fire is
 *   made; over a deadly drop it waits for the shot); any other use (the meal reflex eats beside a walk) is waited for on the
 *   rim, as a player eats before the jump (no new plan: the jump is the way).
 */
export function holdJumps(bot: Bot): () => void {
  tapPlan(bot);
  let replannedAt = 0;
  let saidFor = "";
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  return () => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position || !e.onGround || e.isInWater || e.isInLava) return;
    const c = bot.controlState;
    // The jump key, or forward alone: over a gap of one the plugin's own check often runs over at a sprint, no jump pressed.
    if (!(c.jump || c.forward) || (bot.pathfinder as { isMoving?: () => boolean } | undefined)?.isMoving?.() !== true) return;
    const jump = plannedJump(bot);
    if (!jump?.next) return;
    const watch = jumpWatch(bot);
    const limit = (bot.pathfinder?.movements as { jumpLimit?: JumpLimit } | undefined)?.jumpLimit;
    let why: string | null = null;
    let replan = false;
    const mob = hostileAtLanding(watch.hostiles, jump.to);
    if (mob) {
      why = `a ${mob} at the landing`;
      replan = true;
    } else if (!jump.simple && (limit === "simple" || underFire(bot))) {
      why = limit === "simple" ? "a long jump in a fight's moves" : `a long jump under fire (${underFire(bot)})`;
      replan = true;
    } else {
      const deadly = watch.shot ? deadlyUnderTheFlight(lookup, jump.from, jump.to, bot.health) : null;
      if (deadly) why = `${watch.shot}, and a hit in the flight would put it into ${deadly}: waits for the shot`;
      else if (useSlowKnobs.on && useSlowKnobs.jumps && usingItem(bot)) {
        if (guardUp(bot)) endGuard(bot);
        else why = "an item in use (at its pace the jump falls short): waits for its end";
      }
    }
    if (!why) {
      saidFor = "";
      return;
    }
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
    letGoOfTheJump(bot);
    const key = `${jump.to.x},${jump.to.y},${jump.to.z}:${why.split(":")[0]}`;
    if (key !== saidFor) {
      saidFor = key;
      bot.emit("jump_held" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}, the jump to ${jump.to.x},${jump.to.y},${jump.to.z}: ${why}` as never);
    }
    const now = Date.now();
    if (replan && now - replannedAt >= REPLAN_MS) {
      replannedAt = now;
      const pf = bot.pathfinder as unknown as { movements?: unknown; setMovements?: (m: unknown) => void } | undefined;
      if (pf?.movements && pf.setMovements) pf.setMovements(pf.movements);
    }
  };
}

/** 11e's flight of each bot, armed at its take-off (keepJumpsOnTheirLanding), for airstop1 (nav.ts): that flight is 11e's. */
const flightsKept = new WeakMap<Bot, () => boolean>();

/** airstop1: whether 11e holds a flight of `bot` now (armed at its take-off, until it is down). */
export function jumpFlightKept(bot: Bot): boolean {
  return flightsKept.get(bot)?.() === true;
}

/** 11e: a kept flight ends after this many ticks at most (a simple jump's flight is about 12). */
const KEPT_FLIGHT_TICKS = 25;
/** 11e: the plugin's arrival at a node across (its monitorMovement: within 0.35 on x and on z). */
const ARRIVED = 0.35;
/** 11e: the look this far off the way to the landing (radians, 45 degrees) in a kept jump's flight is turned from it. */
const TURNED = Math.PI / 4;

/**
 * 11e: a simple jump over lava onto a landing one deep with lava past it (landingBetweenLava) kept on its way in its
 * flight. Armed at its take-off (on the ground, the jump key down, the plugin's next node the parkour landing, the gap a
 * column down to lava: `deadly`). In the air short of the landing, when the keys are not the jump's (forward, the look
 * within TURNED of the landing's middle: its plan replaced in the flight, a partial plan's next or a mode's new plan, or
 * its keys let go), the jump's: the look at the landing's middle, forward, no jump. Over it (the plugin's arrival, ARRIVED
 * across) in a replaced plan, or once kept, the keys let go and the speed across taken (the plugin's own stop at the last
 * node of its plan, its fullStop) and no key until down: the fall onto the landing; in the plan it was taken in, the
 * plugin's own walk on. Ends on the ground, in a liquid, or after KEPT_FLIGHT_TICKS; said as `jump_kept` once a flight.
 * z10t-s6 (2aefbe7, 193.7 min): the plan (in danger, a magma cube near) turned back south over a basalt delta's one-wide
 * gap onto the strip one deep past it; replaced 3 ticks into the flight, its keys turned to the next plan's first node
 * north-east, and the body came down in the gap's lava (the round's lab: at the run's own point). A plan rule refusing
 * such jumps (the round's first try) cut the delta's ways: 68 of its 190 simple jumps over lava, and from north of the gap
 * no way on (the server's "no path" at health 15).
 */
export function keepJumpsOnTheirLanding(bot: Bot, deadly: (cell: Vec3) => boolean): () => void {
  tapPlan(bot);
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  let flight: { node: PathNode; plan: PathNode[]; from: Vec3; ticks: number; airborne: boolean; kept: boolean; stopped: boolean } | null = null;
  flightsKept.set(bot, () => flight !== null);
  return () => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position) return;
    if (flight) {
      flight.ticks += 1;
      if (e.isInLava || e.isInWater || flight.ticks > KEPT_FLIGHT_TICKS || (e.onGround && (flight.airborne || flight.ticks > 3))) {
        flight = null;
      } else if (!e.onGround) {
        flight.airborne = true;
        const node = flight.node;
        const dx = node.x - e.position.x;
        const dz = node.z - e.position.z;
        const over = Math.abs(dx) <= ARRIVED && Math.abs(dz) <= ARRIVED;
        // Stopped over the landing: no key of the new plan's until down on it.
        if (flight.stopped) {
          bot.clearControlStates();
          return;
        }
        // The plan the jump was taken in (the plugin's own array, which it shifts at its nodes) still walked: over the
        // landing the plugin's own (on to its next node, or its stop at the last); short of it, its keys as they were
        // (forward, the look within TURNED of the landing).
        const plan = livePath(bot);
        const same = plan === flight.plan;
        const toLanding = Math.atan2(-dx, -dz);
        const turn = Math.abs(Math.atan2(Math.sin(e.yaw - toLanding), Math.cos(e.yaw - toLanding)));
        if (over ? same && !flight.kept : bot.controlState.forward && turn <= TURNED) return;
        if (!flight.kept) {
          flight.kept = true;
          const next = plan[0];
          const why = same ? `the keys ${bot.controlState.forward ? `turned ${Math.round((turn * 180) / Math.PI)} degrees off it` : "let go"} in its flight` : `the plan changed in its flight (next ${next ? `${next.x},${next.y},${next.z}` : "none"})`;
          bot.emit("jump_kept" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}, the jump from ${flight.from.x},${flight.from.y},${flight.from.z} to ${Math.floor(node.x)},${Math.floor(node.y + 0.01)},${Math.floor(node.z)} (one deep, lava past it): ${why}; kept on the landing` as never);
        }
        bot.setControlState("jump", false);
        if (over) {
          // The plugin's stop at a node reached: no keys, no speed across; down onto the landing.
          flight.stopped = true;
          bot.clearControlStates();
          e.velocity.x = 0;
          e.velocity.z = 0;
          return;
        }
        e.yaw = toLanding;
        bot.setControlState("forward", true);
      }
      return;
    }
    const c = bot.controlState;
    if (!e.onGround || e.isInWater || e.isInLava || !c.jump || (bot.pathfinder as { isMoving?: () => boolean } | undefined)?.isMoving?.() !== true) return;
    const jump = plannedJump(bot);
    if (!jump?.next || !jump.simple) return;
    if (!gapCells(jump.from, jump.to).some((g) => deadly(g))) return;
    if (!landingBetweenLava(lookup, jump.from, jump.to, deadly)) return;
    const plan = livePath(bot);
    const node = plan[0];
    if (!node) return;
    flight = { node, plan, from: jump.from, ticks: 0, airborne: false, kept: false, stopped: false };
  };
}

/** For the tests: forget the watch of `bot`. */
export function forgetJumpWatch(bot: Bot): void {
  watches.delete(bot);
}


