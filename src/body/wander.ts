/**
 * Round 6g, item 3: with really no task the bot walks about a little, as a player does: a few steps
 * now and then round the place where it began to wait, and between them it stands and looks round
 * (cosmetics.ts). The only part of the cosmetics that moves the bot, and only:
 *
 * - while the agent waits for a task (the agent's idle routine, src/brain/idle.ts; never in an eval
 *   run, whose agents do not wire it, so no run's scored time has it);
 * - in the overworld, by day, without thunder; no hostile within HOSTILE_RANGE, no neutral mob within
 *   NEUTRAL_RANGE, no enderman or creaking within the presenter's range; healthy and fed; nothing
 *   hurt it, no reflex reacted and no program started for a while;
 * - on flat ground: a straight walk of a few blocks at the level it stands on, every cell under its
 *   box a full, harmless block with free room above, every cell round them either the same floor or
 *   a wall (no edge with a drop), no water, lava or fire within two blocks, no item, orb or mob on the
 *   way (it picks nothing up), never into the spawn point's cells or onto a bed or a respawn anchor;
 * - walking, never sprinting, by the forward key and its own look, nothing dug, placed or used.
 *
 * It stops at once (the key let go in the same tick) when the idle ends (a task or an order came),
 * a program starts, a reflex reacts, the bot is hurt, a hostile comes, night falls, or the bot leaves
 * the way it checked; and it keeps still a while after anything of that kind.
 */
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { cosmeticsHost, cosmeticsOn, lookSensitiveNear, msSinceProgram, setWalkTarget } from "./cosmetics";
import { nearbyEntities } from "./observe";
import { idleHeld } from "./holds";

/** How far from where it began to wait it walks (blocks). */
export const WANDER_RADIUS = 4;
/** One walk's length: at least, at most (blocks). */
const STEP_MIN = 1.5;
const STEP_MAX = 4;
/** Between two walks it stands this long (ms). */
const PAUSE_MS: [number, number] = [8000, 25000];
/** Quiet this long after a program, a hit or a reflex before a walk (ms). */
const QUIET_MS = 20000;
const HOSTILE_RANGE = 24;
const NEUTRAL_RANGE = 8;
/** Day: from when the burning mobs are gone to dusk (the idle shelter's hours, src/brain/idle.ts). */
const DAY_FROM = 1000;
const DAY_UNTIL = 12500;

export type CellAt = (x: number, y: number, z: number) => { name: string; boundingBox: string; shapes?: number[][] } | null;

const AIRS = new Set(["air", "cave_air"]);
/** Plants a player walks through unharmed. */
const SOFT = /^(short_grass|tall_grass|grass|fern|large_fern|dead_bush|dandelion|poppy|blue_orchid|allium|azure_bluet|red_tulip|orange_tulip|white_tulip|pink_tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|pink_petals|wildflowers|leaf_litter|short_dry_grass|tall_dry_grass|bush|firefly_bush)$/;
/** Never stood on or walked past: hurts, burns, sinks, slides, breaks, or is the spawn's own block. */
const BAD_FLOOR = /magma|campfire|fire|lava|water|ice|slime|honey|soul_sand|powder_snow|cactus|sweet_berry|wither_rose|pointed_dripstone|farmland|turtle_egg|sniffer_egg|frogspawn|bed$|respawn_anchor|tnt|pressure_plate|tripwire|sculk_sensor|sculk_shrieker|scaffolding|cobweb|bubble_column|kelp|seagrass|leaves$/;
/** Liquids and fire nearby rule the walk out. */
const NEAR_DANGER = /lava|fire|water|bubble_column|cactus|sweet_berry|wither_rose|powder_snow|cobweb|magma/;

const FULL = (shapes: number[][] | undefined): boolean => !!shapes && shapes.length === 1 && shapes[0][0] === 0 && shapes[0][1] === 0 && shapes[0][2] === 0 && shapes[0][3] === 1 && shapes[0][4] === 1 && shapes[0][5] === 1;

/** A cell a player's feet or head go through unharmed. */
export function passable(cell: ReturnType<CellAt>): boolean {
  if (!cell) return false;
  return AIRS.has(cell.name) || (cell.boundingBox === "empty" && SOFT.test(cell.name));
}

/** A full block to stand on that does nothing to a player. */
export function goodFloor(cell: ReturnType<CellAt>): boolean {
  if (!cell || cell.boundingBox !== "block" || BAD_FLOOR.test(cell.name)) return false;
  return cell.shapes === undefined || FULL(cell.shapes);
}

/** A cell to stand in at feet level y: floor under it, room for feet and head. */
export function standable(at: CellAt, x: number, y: number, z: number): boolean {
  return goodFloor(at(x, y - 1, z)) && passable(at(x, y, z)) && passable(at(x, y + 1, z));
}

/** A wall at feet level: solid, harmless; the bot cannot step off there. */
function wall(at: CellAt, x: number, y: number, z: number): boolean {
  const feet = at(x, y, z);
  const head = at(x, y + 1, z);
  return !!feet && feet.boundingBox === "block" && !NEAR_DANGER.test(feet.name) && !!head && !NEAR_DANGER.test(head.name);
}

/**
 * Whether a straight walk at feet level `y` from `from` to `to` (both points) is on flat, safe ground:
 * every cell under the bot's box along it standable, every cell round them standable or a wall, no
 * danger within two cells, none of the `kept` cells touched.
 */
export function flatWay(at: CellAt, from: Vec3, to: Vec3, y: number, kept: (x: number, y: number, z: number) => boolean = () => false): boolean {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.ceil(length / 0.2));
  const cells = new Set<string>();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = from.x + (to.x - from.x) * t;
    const pz = from.z + (to.z - from.z) * t;
    // The box (0.6 wide) and a little more.
    for (const dx of [-0.36, 0.36]) for (const dz of [-0.36, 0.36]) cells.add(`${Math.floor(px + dx)},${Math.floor(pz + dz)}`);
  }
  const checked = new Map<string, boolean>();
  const ok = (x: number, z: number): boolean => {
    const key = `${x},${z}`;
    let v = checked.get(key);
    if (v === undefined) {
      v = standable(at, x, y, z) && !kept(x, y, z) && !kept(x, y + 1, z) && !kept(x, y - 1, z);
      checked.set(key, v);
    }
    return v;
  };
  for (const key of cells) {
    const [x, z] = key.split(",").map(Number);
    if (!ok(x, z)) return false;
    // Round it: the same floor or a wall; nothing with a drop.
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        if (!(ok(x + dx, z + dz) || wall(at, x + dx, y, z + dz))) return false;
      }
    }
    // No liquid, fire or the like within two, from under the floor to over the head.
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -1; dy <= 2; dy++) {
          const c = at(x + dx, y + dy, z + dz);
          if (!c) return false;
          if (NEAR_DANGER.test(c.name)) return false;
        }
      }
    }
  }
  return true;
}

/** The ways to walk from `feet` (a point) within `radius` of `anchor` (a cell), as cell centres at feet level. */
export function wanderTargets(at: CellAt, feet: Vec3, anchor: Vec3, radius = WANDER_RADIUS, kept: (x: number, y: number, z: number) => boolean = () => false, clear: (from: Vec3, to: Vec3) => boolean = () => true): Vec3[] {
  const y = Math.floor(feet.y);
  const out: Vec3[] = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > radius * radius) continue;
      const target = new Vec3(Math.floor(anchor.x) + dx + 0.5, y, Math.floor(anchor.z) + dz + 0.5);
      const d = Math.hypot(target.x - feet.x, target.z - feet.z);
      if (d < STEP_MIN || d > STEP_MAX) continue;
      if (!clear(feet, target)) continue;
      if (!flatWay(at, feet, target, y, kept)) continue;
      out.push(target);
    }
  }
  return out;
}

/** Why the bot may not walk about now, or null. */
export function wanderRefusal(bot: Bot, quiet: { hurtAt: number; reflexAt: number }, now = Date.now(), walking = false): string | null {
  if (!cosmeticsOn(bot)) return "cosmetics off";
  // A build in the background (src/body/holds.ts): the wander never walks during it.
  const held = idleHeld(bot);
  if (held) return held;
  const host = cosmeticsHost(bot);
  if (!host) return "cosmetics off";
  const e = bot.entity;
  if (!e?.position) return "no entity";
  const dim = String(bot.game?.dimension ?? "");
  if (!dim.includes("overworld")) return "not in the overworld";
  const tod = ((Number(bot.time?.timeOfDay ?? 0) % 24000) + 24000) % 24000;
  if (tod < DAY_FROM || tod >= DAY_UNTIL) return "not day";
  if ((bot.thunderState ?? 0) > 0) return "thunder";
  if (host.programRunning() || msSinceProgram(bot) < QUIET_MS) return "a program";
  if (host.reflexActive() || host.fighting() || now - quiet.reflexAt < QUIET_MS) return "a reflex";
  if (now - quiet.hurtAt < QUIET_MS) return "hurt lately";
  if ((bot.health ?? 0) < 14 || (bot.food ?? 0) < 8) return "health or food low";
  if (!e.onGround || (e as unknown as { isInWater?: boolean }).isInWater || (e as unknown as { isInLava?: boolean }).isInLava) return "not on dry ground";
  if ((bot as unknown as { vehicle?: unknown }).vehicle || bot.isSleeping || bot.currentWindow) return "busy";
  if ((bot as unknown as { targetDigBlock?: unknown }).targetDigBlock || bot.usingHeldItem) return "busy";
  if ((bot as unknown as { pathfinder?: { isMoving?: () => boolean } }).pathfinder?.isMoving?.()) return "walking";
  // Its own walk holds forward; any other key is someone else's.
  for (const c of ["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const) if (bot.getControlState(c) && !(walking && c === "forward")) return "a key held";
  if (lookSensitiveNear(bot)) return "an enderman or a creaking near";
  if (nearbyEntities(bot, { kind: "hostile", maxDistance: HOSTILE_RANGE }).length > 0) return "a hostile near";
  if (nearbyEntities(bot, { kind: "neutral", maxDistance: NEUTRAL_RANGE }).length > 0) return "a neutral mob near";
  return null;
}

/** Cells walking may not touch: the world spawn's two cells and the one under them, and any the caller adds (6e's spawn cell). */
const KEPT = new WeakMap<Bot, (x: number, y: number, z: number) => boolean>();

/** More cells the wander keeps off (round 6e's spawn cell, when that round is in the line). */
export function keepWanderOff(bot: Bot, kept: ((x: number, y: number, z: number) => boolean) | null): void {
  if (kept) KEPT.set(bot, kept);
  else KEPT.delete(bot);
}

function keptBy(bot: Bot): (x: number, y: number, z: number) => boolean {
  const spawn = (bot as unknown as { spawnPoint?: Vec3 }).spawnPoint;
  const extra = KEPT.get(bot);
  return (x, y, z) => {
    if (spawn && x === Math.floor(spawn.x) && z === Math.floor(spawn.z) && y >= Math.floor(spawn.y) - 1 && y <= Math.floor(spawn.y) + 1) return true;
    return extra ? extra(x, y, z) : false;
  };
}

/** No item, orb, arrow or mob within 1.2 of the way (walked over, an item would be picked up). */
function clearOfEntities(bot: Bot): (from: Vec3, to: Vec3) => boolean {
  const others = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 12);
  return (from, to) => {
    const ab = to.minus(from);
    const len2 = ab.x * ab.x + ab.z * ab.z;
    for (const e of others) {
      const p = e.position;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - from.x) * ab.x + (p.z - from.z) * ab.z) / len2));
      const d = Math.hypot(from.x + ab.x * t - p.x, from.z + ab.z * t - p.z);
      if (d < 1.2 && Math.abs(p.y - from.y) < 2.5) return false;
    }
    return true;
  };
}

function cellAt(bot: Bot): CellAt {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox, shapes: b.shapes } : null;
  };
}

export type WanderTrace = (type: string, data: Record<string, unknown>) => void;

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
  });
}

/**
 * One straight walk to `target` (a cell centre at the feet's level). Every tick: the look toward it,
 * the forward key; stopped, the key let go in that same tick, by the signal, a program's start, a
 * reaction's start, a hurt, any refusal, leaving the way, or too long a walk.
 */
function walkTo(bot: Bot, target: Vec3, signal: AbortSignal, check: () => string | null): Promise<string> {
  return new Promise((resolve) => {
    const start = bot.entity.position.clone();
    const y = start.y;
    const length = Math.hypot(target.x - start.x, target.z - start.z);
    const startedAt = Date.now();
    // A walk is about 4.3 blocks a second; four times that and a second more is "stuck".
    const limitMs = (length / 4.3) * 4000 + 1000;
    const events = bot as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    let ended = false;
    const end = (why: string): void => {
      if (ended) return;
      ended = true;
      bot.setControlState("forward", false);
      setWalkTarget(bot, null);
      bot.removeListener("physicsTick", onTick);
      events.removeListener("cosmetics_program", onProgram);
      events.removeListener("reaction_start", onReaction);
      events.removeListener("death", onDeath);
      signal.removeEventListener("abort", onAbort);
      resolve(why);
    };
    const onProgram = (): void => end("a program starts");
    const onReaction = (): void => end("a reflex reacts");
    const onDeath = (): void => end("death");
    const onAbort = (): void => end("the wait ended");
    const onTick = (): void => {
      const why = check();
      if (why) return end(why);
      const p = bot.entity.position;
      if (Math.abs(p.y - y) > 0.01) return end("left the level");
      // Off the line it checked by more than the box's half and a little.
      const ab = target.minus(start);
      const len2 = ab.x * ab.x + ab.z * ab.z;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - start.x) * ab.x + (p.z - start.z) * ab.z) / len2));
      if (Math.hypot(start.x + ab.x * t - p.x, start.z + ab.z * t - p.z) > 0.45) return end("left the way");
      const left = Math.hypot(target.x - p.x, target.z - p.z);
      if (left < 0.3) return end("arrived");
      if (Date.now() - startedAt > limitMs) return end("too slow");
      void bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), bot.entity.pitch);
      bot.setControlState("sprint", false);
      bot.setControlState("forward", true);
    };
    events.on("cosmetics_program", onProgram);
    events.on("reaction_start", onReaction);
    events.on("death", onDeath);
    signal.addEventListener("abort", onAbort);
    if (signal.aborted) return end("the wait ended");
    setWalkTarget(bot, target);
    bot.on("physicsTick", onTick);
  });
}

/**
 * Walks about while `signal` holds: stands a while, then, when nothing speaks against it, a short
 * straight walk on safe flat ground within WANDER_RADIUS of where it began; again and again.
 */
export interface WanderOptions {
  rng?: () => number;
  /** The stand between two walks (ms), shortest and longest; a test's shorter. */
  pauseMs?: [number, number];
}

export async function wanderAbout(bot: Bot, signal: AbortSignal, trace: WanderTrace = () => undefined, options: WanderOptions = {}): Promise<void> {
  const rng = options.rng ?? Math.random;
  const [pauseMin, pauseMax] = options.pauseMs ?? PAUSE_MS;
  if (!cosmeticsOn(bot) || !bot.entity?.position) return;
  let anchor = bot.entity.position.floored();
  const quiet = { hurtAt: -Infinity, reflexAt: -Infinity };
  const onHurt = (entity: { id?: number }): void => {
    if (entity?.id === bot.entity?.id) quiet.hurtAt = Date.now();
  };
  const onReaction = (): void => {
    quiet.reflexAt = Date.now();
  };
  const events = bot as unknown as { on(e: string, f: (...a: never[]) => void): void; removeListener(e: string, f: (...a: never[]) => void): void };
  events.on("entityHurt", onHurt);
  events.on("reaction_start", onReaction);
  let walks = 0;
  try {
    while (!signal.aborted) {
      await pause(pauseMin + rng() * (pauseMax - pauseMin), signal);
      if (signal.aborted) break;
      const refused = wanderRefusal(bot, quiet);
      if (refused) continue;
      const feet = bot.entity.position;
      // Carried off by something else (a reflex, the shelter): the new place is its place.
      if (Math.hypot(feet.x - (anchor.x + 0.5), feet.z - (anchor.z + 0.5)) > WANDER_RADIUS + 3 || Math.abs(feet.y - anchor.y) > 1) anchor = feet.floored();
      const targets = wanderTargets(cellAt(bot), feet, anchor, WANDER_RADIUS, keptBy(bot), clearOfEntities(bot));
      if (targets.length === 0) continue;
      const target = targets[Math.floor(rng() * targets.length)];
      const from = feet.clone();
      const why = await walkTo(bot, target, signal, () => wanderRefusal(bot, quiet, Date.now(), true));
      walks += 1;
      const p = bot.entity?.position;
      trace("idle_wander", { walk: walks, from: round(from), to: round(target), at: p ? round(p) : null, ended: why });
    }
  } finally {
    events.removeListener("entityHurt", onHurt);
    events.removeListener("reaction_start", onReaction);
    setWalkTarget(bot, null);
  }
}

function round(p: Vec3): { x: number; y: number; z: number } {
  const r = (n: number): number => Math.round(n * 10) / 10;
  return { x: r(p.x), y: r(p.y), z: r(p.z) };
}
