// A creeper about to go off (round 6j). The owner, 2026-11-20 (translated): "Against creepers too, in close
// combat when it is about to blow, it should raise the shield, or run away if possible." The line's body
// ran from a creeper within 6 (reflexes.ts ALWAYS_FLEE) and read nothing of its fuse.
//
// What the client gets (minecraft-data 1.21.11): the creeper's metadata 16 `swell_dir` (1 while it
// fuses, -1 else) and 18 `is_ignited` (flint and steel: it goes off whatever the player does), as a
// player sees it flash and swell and hears its hiss. On the server its swell goes up a tick while the
// direction is 1 and down a tick while it is -1, and at 30 (1.5 s) it explodes; its swell goal keeps the
// direction at 1 while its target is within 7 blocks and in its sight, and the creeper stands still
// meanwhile. So a player gets out by being further than 7 before the 30 ticks are up; the blast (power
// 3) hurts within 6. A shield raised toward the blast blocks it (1.21.5 on: the `blocks_attacks`
// component, from within 90 degrees of the facing, raised 5 ticks at least).
//
// The rule (meetCreeper): a creeper fusing within 7 (14 a charged one) is met at once, before any reaction
// but those that save a life (lava, air, fire): out of its reach by a straight sprint where the ground
// lets the bot get beyond 7 with SHIELD_LEAD_MS to spare (escapeMs, the run over the cells looked at:
// no lava, no water, no drop that hurts); else, a shield carried, the shield up facing it until the
// blast (or until it stops swelling), then on as before; no shield: the sprint, as far as it gets. The
// sprint gives way to the shield when it falls behind. Never a hit on a fusing creeper (combat.ts).
//
// 7a (z1m-s1, 86.3 min: the run stalled, the shield up 1.4 s facing it, 6.8 lost through it): the reaction is the
// only one that steers the look and the shield while it runs (reflexes.ts shieldBeside keeps the guard out of it:
// beside it the guard had turned the bot to a skeleton's draw, the sprint with it, and lowered the shield after
// the shot). And it holds its own: the sprint keeps the run's yaw, a shield up is lowered before it (no sprint
// with a shield up), the look toward it goes out every tick (a use packet carries a rotation the server takes,
// and mineflayer sends no look again while its own is unchanged), and the shield is raised again whenever the
// server says the hand is down (the bot's own living-entity flags; mineflayer's usingHeldItem is cleared by any
// entity event of any entity).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { sleep, waitFor, type ActionContext } from "./context";
import { standable } from "./blastFloor";
import { FIGHT_LANDING, columnDrop, unsafeDrop } from "./fightEdge";
import { keepStepsOnTheirLanding } from "./nav";
import { carriesShield, readyShield, shieldInOffHand } from "./shield";
import { entityInReach } from "./vanilla";
import { creeperStruckInCell, ownCellKnobs, strikeCreeperInCell } from "./ownCell";
import { isDead } from "./threats";

/** The creeper's metadata: the swell's direction, charged, ignited. */
export const SWELL_DIR = 16;
export const POWERED = 17;
export const IGNITED = 18;
/** Ticks from the first swell to the blast. */
export const FUSE_TICKS = 30;
const TICK = 50;
/** Its swell goes on while the target is within this (vanilla's 7, squared 49). */
export const SWELL_KEEPS_WITHIN = 7;
/** The sprint goes on to this (a little past 7, where its swell stops: the server's position of the bot is a tick behind). */
export const OUT_AT = 7.4;
/** The blast's reach (power 3: damage within 6); a charged one twice it. */
export const BLAST_REACH = 6;
/**
 * A run is in time when it gets the bot this far by the blast: past the blast's reach, no harm (on the line,
 * server 4: the flight along a wall was 6.2 to 6.7 off at the blast in 3 of 3, nothing lost).
 */
export const SAFE_AT = BLAST_REACH + 0.3;
/** The shield up this long before the blast, at least: 5 ticks raised before it blocks, and a tick of the packets'. */
export const SHIELD_LEAD_MS = 300;
/** The sprint's start (a tick to see it, the turn, the first steps up to speed). */
export const START_MS = 150;
/** Sprinting 5.6 blocks a second on flat ground, walking 4.3 (food 6 or less: no sprint). The line's flight ran 11 blocks in 2.0 s from standing (server 4). */
export const SPRINT = 5.6;
export const WALK = 4.3;

interface Swell {
  dir: number;
  swell: number;
  at: number;
  ignited: boolean;
  powered: boolean;
}

const swells = new WeakMap<Bot, Map<number, Swell>>();
const watched = new WeakSet<Bot>();

function swellsOf(bot: Bot): Map<number, Swell> {
  let m = swells.get(bot);
  if (!m) swells.set(bot, (m = new Map()));
  return m;
}

/** The swell by the clock now, from what was known at `s.at` (pure). */
export function swellAt(s: Swell, now: number): number {
  const ticks = (now - s.at) / TICK;
  return Math.max(0, Math.min(FUSE_TICKS, s.swell + s.dir * ticks));
}

/** What a creeper's swell is read from: the client's entity, or a test's. */
export type CreeperLike = { id: number; name?: string; metadata?: unknown };

/** Notes a creeper's swell from its metadata (the client's entity), advancing the old one to now first. */
export function noteSwell(bot: Bot, entity: CreeperLike, now = Date.now()): Swell | null {
  if (entity.name !== "creeper") return null;
  const meta = entity.metadata as unknown[] | undefined;
  const dirRaw = meta?.[SWELL_DIR];
  const ignited = meta?.[IGNITED] === true;
  const powered = meta?.[POWERED] === true;
  const dir = ignited ? 1 : typeof dirRaw === "number" && dirRaw > 0 ? 1 : -1;
  const map = swellsOf(bot);
  const old = map.get(entity.id);
  // A tick of the server's before the packet came: the swell it began with.
  const swell = old ? swellAt(old, now) : dir > 0 ? 1 : 0;
  const s: Swell = { dir, swell, at: now, ignited, powered };
  map.set(entity.id, s);
  return s;
}

/** Watches the creepers' metadata (once per bot): each change of their swell noted as it comes. */
export function watchCreepers(bot: Bot, onFuse?: (entity: Entity) => void): void {
  if (watched.has(bot) || typeof bot.on !== "function") return;
  watched.add(bot);
  bot.on("entityUpdate", (entity: Entity) => {
    if (entity.name !== "creeper") return;
    const before = swellsOf(bot).get(entity.id)?.dir ?? -1;
    const s = noteSwell(bot, entity);
    if (s && s.dir > 0 && before <= 0) onFuse?.(entity);
  });
  bot.on("entityGone", (entity: Entity) => {
    swellsOf(bot).delete(entity.id);
  });
}

/** Whether a creeper fuses now (its swell going up), by what the client knows. */
export function isFusing(bot: Bot, entity: CreeperLike): boolean {
  if (entity.name !== "creeper") return false;
  const s = swellsOf(bot).get(entity.id) ?? noteSwell(bot, entity);
  return !!s && s.dir > 0;
}

export interface Fuse {
  id: number;
  distance: number;
  /** The swell now, 0 to 30. */
  swell: number;
  /** Until the blast, while it keeps swelling. */
  msLeft: number;
  ignited: boolean;
  powered: boolean;
}

/** The creepers fusing within `range`, the soonest blast first. */
export function fusing(bot: Bot, range = 2 * BLAST_REACH + 2, now = Date.now()): Fuse[] {
  const out: Fuse[] = [];
  const me = bot.entity.position;
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "creeper" || !e.position) continue;
    const s = swellsOf(bot).get(e.id) ?? noteSwell(bot, e, now);
    if (!s || s.dir <= 0) continue;
    const distance = e.position.distanceTo(me);
    if (distance > range) continue;
    const swell = swellAt(s, now);
    out.push({ id: e.id, distance: Math.round(distance * 100) / 100, swell, msLeft: Math.max(0, (FUSE_TICKS - swell) * TICK), ignited: s.ignited, powered: s.powered });
  }
  return out.sort((a, b) => a.msLeft - b.msLeft);
}

// ---- the way out ---------------------------------------------------------------------------------

type Cell = { name: string; boundingBox: string } | null | undefined;
export type CellAt = (x: number, y: number, z: number) => Cell;

const NOT_RUN_THROUGH = new Set(["lava", "fire", "soul_fire", "water", "bubble_column", "cobweb", "powder_snow", "sweet_berry_bush", "magma_block", "campfire", "soul_campfire"]);
const open = (c: Cell): boolean => !!c && c.boundingBox === "empty" && !NOT_RUN_THROUGH.has(c.name);
const floor = (c: Cell): boolean => !!c && c.boundingBox === "block" && !NOT_RUN_THROUGH.has(c.name);

export interface Run {
  /** The yaw to run in (mineflayer's: 0 faces -z). */
  yaw: number;
  /** Blocks run until out (beyond `outAt` of the creeper), or, not out, as far as the ground lets it. */
  blocks: number;
  /** Blocks of safe ground that way, less the stop: as far as the sprint may go. */
  room: number;
  /** The jumps on the way (a step up). */
  jumps: number;
  /** It gets out; false: the farthest a run gets from it (for a bot with no shield). */
  out: boolean;
  /** Its distance from the creeper at the end. */
  end: number;
}

/** Ground past the point a run gets out, safe too: the sprint's stop and the blast's push (2 blocks at 6.4 off, server 4). */
const STOP_ROOM = 1.5;
/** How far a run is looked at. */
const RUN_LOOK = 9;
/** 7l: a run past it (bestRun's `past`) is looked at this far, and keeps this far from its middle on the way (its body and the bot's, 0.3 each: a brush at most). */
const PAST_LOOK = 12;
export const PAST_CLEAR = 0.6;

/**
 * 7l: another creeper about while one is met (z1s-s6, 43.4 min: the run from one went toward the next, which fused
 * behind the bot unseen by the reaction). A run never goes nearer to one than it starts (the way toward it is its
 * fuse), and gets out of the reach of each that fuses as well as of the one met.
 */
export interface OtherCreeper {
  x: number;
  y: number;
  z: number;
  fusing: boolean;
  powered?: boolean;
}

/** The reach a run gets out of: past the blast's, a charged one's twice it. */
const outOf = (powered: boolean | undefined): number => (powered ? 2 * BLAST_REACH + 0.3 : SAFE_AT);

/**
 * The shortest straight run out of the creeper's reach from `from` (the feet) over the cells `cellAt`
 * gives: 16 directions, half a block a step, up one with a jump, down two at most (no fall that hurts),
 * nothing run through that burns, holds or slows (lava, water, cobweb, berry bushes, magma), the head's
 * cell open all the way, never nearer to it than at the start (no way past it), and a block and a half of
 * the same past the point (the sprint's stop, the blast's push). When none gets out
 * within 9 blocks: the run that ends farthest from it, `out` false. Null when no direction has a step.
 * 7l, `others`: the other creepers about, none come nearer on the way, and each that fuses out of reach too; `past`:
 * a run by it and on, out of reach beyond it, never within PAST_CLEAR of it (64 directions, 12 blocks looked at).
 * Pure.
 */
export function bestRun(cellAt: CellAt, from: { x: number; y: number; z: number }, creeper: { x: number; y: number; z: number }, outAt = SAFE_AT, others: ReadonlyArray<OtherCreeper> = [], options: { past?: boolean } = {}): Run | null {
  let best: Run | null = null;
  let farthest: Run | null = null;
  const others0 = others.map((o) => Math.hypot(from.x - o.x, from.y - o.y, from.z - o.z));
  // 7l: a run past it in 64 directions (a lane by its body is narrow), the others in 16.
  const ways = options.past ? 64 : 16;
  for (let k = 0; k < ways; k++) {
    const yaw = (k * 2 * Math.PI) / ways;
    const dx = -Math.sin(yaw);
    const dz = -Math.cos(yaw);
    let fy = Math.floor(from.y + 0.01);
    let jumps = 0;
    let cx = Math.floor(from.x);
    let cz = Math.floor(from.z);
    let out: number | null = null;
    let safe = 0;
    const d0 = Math.hypot(from.x - creeper.x, from.y - creeper.y, from.z - creeper.z);
    let end = d0;
    for (let s = 0.5; s <= (options.past ? PAST_LOOK : RUN_LOOK) + STOP_ROOM; s += 0.5) {
      const x = from.x + dx * s;
      const z = from.z + dz * s;
      const nx = Math.floor(x);
      const nz = Math.floor(z);
      if (nx !== cx || nz !== cz) {
        // Into the next cell: level, a step up (with room over the head where the jump starts), or down.
        if (!open(cellAt(nx, fy, nz))) {
          if (floor(cellAt(nx, fy, nz)) && open(cellAt(nx, fy + 1, nz)) && open(cellAt(nx, fy + 2, nz)) && open(cellAt(cx, fy + 2, cz))) {
            fy += 1;
            jumps += 1;
          } else break;
        } else if (!open(cellAt(nx, fy + 1, nz))) break;
        else if (!floor(cellAt(nx, fy - 1, nz))) {
          if (open(cellAt(nx, fy - 1, nz)) && floor(cellAt(nx, fy - 2, nz))) fy -= 1;
          else if (open(cellAt(nx, fy - 1, nz)) && open(cellAt(nx, fy - 2, nz)) && floor(cellAt(nx, fy - 3, nz))) fy -= 2;
          else break;
        }
        cx = nx;
        cz = nz;
      }
      const d = Math.hypot(x - creeper.x, fy - creeper.y, z - creeper.z);
      // Never toward it or past it (its body is in the way, and nearer is the blast's worst).
      // 7l, `past`: by it rather, never within PAST_CLEAR of its middle (the bare bot's run past it, z1t-s5).
      if (options.past ? d < PAST_CLEAR : d < d0 - 0.25) break;
      // 7l: nor toward another; out of the reach of each that fuses too.
      let othersOut = true;
      let toward = false;
      for (let i = 0; i < others.length; i++) {
        const o = others[i];
        const od = Math.hypot(x - o.x, fy - o.y, z - o.z);
        if (od < others0[i] - 0.25) toward = true;
        if (o.fusing && od < outOf(o.powered)) othersOut = false;
      }
      if (toward) break;
      safe = s;
      if (out === null) {
        end = d;
        if (d >= outAt && othersOut) out = s;
      }
    }
    if (out !== null && safe >= out + STOP_ROOM) {
      const cost = out + 0.5 * jumps;
      const bestCost = best ? best.blocks + 0.5 * best.jumps : Infinity;
      // The shortest; of runs as short, the one that ends further off (straighter away).
      if (cost < bestCost - 1e-9 || (Math.abs(cost - bestCost) < 1e-9 && best && end > best.end)) best = { yaw, blocks: out, room: safe - STOP_ROOM, jumps, out: true, end };
    } else if (safe > 0) {
      // Not out: as far as it goes, short of its last block (the stop).
      const blocks = Math.max(0.5, Math.min(out ?? safe, safe - STOP_ROOM));
      const x = from.x + dx * blocks;
      const z = from.z + dz * blocks;
      const d = Math.hypot(x - creeper.x, from.y - creeper.y, z - creeper.z);
      if (!farthest || d > farthest.end) farthest = { yaw, blocks, room: blocks, jumps, out: false, end: d };
    }
  }
  return best ?? farthest;
}

// ---- 8m: the blast's push and the edge behind ------------------------------------------------------------------
// The owner, 2026-11-23 (translated): "I don't necessarily think the agent jumps into the abyss on purpose with a
// creeper; rather it is thrown into it by the explosion. I watched that live a few days ago: it stood at an edge,
// blocked with a shield, and the explosion threw it down a drop. A rule for the agent at a creeper's explosion: at the
// moment it goes off, the agent should be at least 2 blocks away from an edge with a deep drop, in the exact direction
// from the creeper (the knockback's direction)." A shield blocks the blast's hurt, not its push (6j's drills: 2 to 2.2
// blocks at a blast 2 off, the shield up).

/** 8m: the owner's 2 blocks: no deep drop this near along the blast's push. */
export const BLAST_EDGE_KEEP = 2;
/** 8m: a stand clear of the push is looked for this far across (a step or two). */
const CLEAR_STAND_LOOK = 2;

type CellLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * 8m: whether a creeper's blast at `creeper` pushes a body at `feet` over a deep drop: along the level line from the
 * creeper through the feet, the cells up to BLAST_EDGE_KEEP on (every half block) at the floor's level: a block there
 * is floor, on; a block at the feet's level stops the push (false); an open one over a column the health does not
 * outlive with 7b's margin (fightEdge.ts columnDrop against unsafeDrop, as blastFloor's stands and the rim guard weigh
 * a drop: water breaks the fall, lava under it at any depth) is the drop. Pure.
 */
export function blastPushesOver(blockAt: CellLookup, feet: { x: number; y: number; z: number }, creeper: { x: number; y?: number; z: number }, health: number): boolean {
  const ux = feet.x - creeper.x;
  const uz = feet.z - creeper.z;
  const len = Math.hypot(ux, uz);
  if (len < 0.05) return false;
  const top = Math.floor(feet.y - 0.01);
  const deep = unsafeDrop(health);
  for (let d = 0.5; d <= BLAST_EDGE_KEEP + 1e-9; d += 0.5) {
    const x = Math.floor(feet.x + (ux / len) * d);
    const z = Math.floor(feet.z + (uz / len) * d);
    if (blockAt(new Vec3(x, top + 1, z))?.boundingBox === "block") return false;
    if (blockAt(new Vec3(x, top, z))?.boundingBox === "block") continue;
    if (columnDrop(blockAt, x, top, z) >= deep) return true;
  }
  return false;
}

/**
 * 8m: the nearest stand within CLEAR_STAND_LOOK across (its own cell's middle too), on the feet's level (blastFloor.ts
 * standable), no nearer the creeper than the feet, that the blast's push does not carry over a deep drop
 * (blastPushesOver), reached by a straight walk over stands of the same level; its middle, or null. Pure.
 */
export function clearStand(blockAt: CellLookup, feet: { x: number; y: number; z: number }, creeper: { x: number; y: number; z: number }, health: number): Vec3 | null {
  const fx = Math.floor(feet.x);
  const fy = Math.floor(feet.y + 0.2);
  const fz = Math.floor(feet.z);
  const d0 = Math.hypot(feet.x - creeper.x, feet.y - creeper.y, feet.z - creeper.z);
  let best: { at: Vec3; cost: number } | null = null;
  for (let dx = -CLEAR_STAND_LOOK; dx <= CLEAR_STAND_LOOK; dx++) {
    for (let dz = -CLEAR_STAND_LOOK; dz <= CLEAR_STAND_LOOK; dz++) {
      const cell = new Vec3(fx + dx, fy, fz + dz);
      if (!standable(blockAt, cell)) continue;
      const mid = new Vec3(cell.x + 0.5, feet.y, cell.z + 0.5);
      if (Math.hypot(mid.x - creeper.x, mid.y - creeper.y, mid.z - creeper.z) < d0 - 0.25) continue;
      if (blastPushesOver(blockAt, mid, creeper, health)) continue;
      const cost = Math.hypot(mid.x - feet.x, mid.z - feet.z);
      if (best && cost >= best.cost) continue;
      let way = true;
      for (let s = 0.25; s < cost && way; s += 0.25) {
        const t = s / cost;
        way = standable(blockAt, new Vec3(Math.floor(feet.x + (mid.x - feet.x) * t), fy, Math.floor(feet.z + (mid.z - feet.z) * t)));
      }
      if (way) best = { at: mid, cost };
    }
  }
  return best?.at ?? null;
}

/** The time a run takes: the start, its blocks at the pace, a little for each jump. */
export function runMs(run: Run, sprinting: boolean): number {
  return START_MS + (run.blocks / (sprinting ? SPRINT : WALK)) * 1000 + run.jumps * 100;
}

export type CreeperAnswer = { what: "run"; run: Run; ms: number } | { what: "shield" } | { what: "run_anyway"; run: Run | null };

/**
 * What to do about a creeper fusing `msLeft` from its blast (pure): run when the run gets out with
 * SHIELD_LEAD_MS to spare (the shield still in time if the run falls behind); else the shield when one is
 * carried; else run anyway (further off, less of the blast). 15i, `stand` (kitMeetsCreepers: the full kit): the shield,
 * no run.
 */
export function answerFuse(msLeft: number, run: Run | null, sprinting: boolean, shield: boolean, stand = false): CreeperAnswer {
  // 15i, the owner's word: in the full kit the blast goes off with the shield up facing it, no run.
  if (stand && shield) return { what: "shield" };
  if (run?.out) {
    const ms = runMs(run, sprinting);
    if (ms <= msLeft - SHIELD_LEAD_MS) return { what: "run", run, ms };
  }
  if (shield) return { what: "shield" };
  return { what: "run_anyway", run };
}

/** Whether the server has the bot using an item now: its own living-entity flags (bit 1), as the server sends them. */
export function handRaised(bot: Bot): boolean {
  const keys = (bot.registry?.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined> | undefined)?.player?.metadataKeys;
  const at = keys ? keys.indexOf("living_entity_flags") : -1;
  const flags = (bot.entity as unknown as { metadata?: unknown[] } | undefined)?.metadata?.[at >= 0 ? at : 8];
  return typeof flags === "number" && (flags & 1) === 1;
}

/** The look's hair to either side (radians, 0.23 degrees): more than mineflayer's step of 0.15 degrees, nothing for the shield's 90. */
const LOOK_HAIR = 0.004;
/** After a raise the server's flag comes back within a tick or two: no second raise before this. */
const RAISE_AGAIN_MS = 200;

/** The bot's world as cells, for bestRun. */
function cellsOf(bot: Bot): CellAt {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

/** The creeper fusing that the reflexes meet now: within 7 of the bot (14 charged), the soonest; null when none. */
export function fuseToMeet(bot: Bot, now = Date.now()): (Fuse & { why: string }) | null {
  if (!bot.entity) return null;
  const f = fusing(bot, 2 * SWELL_KEEPS_WITHIN, now).find((x) => x.distance <= (x.powered ? 2 * SWELL_KEEPS_WITHIN : SWELL_KEEPS_WITHIN) && !struckDead(bot, x.id));
  if (!f) return null;
  return { ...f, why: `a${f.powered ? " charged" : ""} creeper fusing ${f.distance.toFixed(1)} blocks away, its blast in about ${(f.msLeft / 1000).toFixed(1)} s` };
}

/**
 * cell1 (ownCell.ts): a creeper the strikes in the bot's own cell killed lies a second with its swell as it was: no fuse to
 * meet (before, the meeting met it again tick by tick, "then the next" eight times). With the round's creeper knob off: as the
 * line (no creeper dies of the reaction's own strikes there).
 */
function struckDead(bot: Bot, id: number): boolean {
  const e = bot.entities[id];
  return ownCellKnobs.fight && ownCellKnobs.creeper && isDead(bot, e ?? { id });
}

/** For the trace (runner.ts). */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("creeper_watch", data);
  } catch {
    // a listener's trouble is not the reflex's
  }
}

/**
 * The knobs for the measurements: the line's answer (none) or this one's. 7l's parts, each on by default:
 * `all`, every creeper about watched in the meeting (the run's way, the shield's facing, the next one met in the
 * same reaction with the shield still up); `away`, the way out of their area after the meeting; `late`, too late
 * for the shield to come up: the one at hand struck, then the sprint's jump away (the measure's answer, 7l.md);
 * `past`, no shield and no straight way out: the sprint by it where one gets out, else a hit and the dash.
 */
export const creeperKnobs = {
  meet: (process.env.CREEPER_MEET ?? "on").trim().toLowerCase() !== "off",
  all: (process.env.CREEPER_ALL ?? "on").trim().toLowerCase() !== "off",
  away: (process.env.CREEPER_AWAY ?? "on").trim().toLowerCase() !== "off",
  late: (process.env.CREEPER_LATE ?? "on").trim().toLowerCase() !== "off",
  past: (process.env.CREEPER_PAST ?? "on").trim().toLowerCase() !== "off",
  /** 24a: no shield and no way out at a pit's bottom: no dash, the block over the head, down (inPit, see below). */
  pit: (process.env.CREEPER_PIT ?? "on").trim().toLowerCase() !== "off"
};

// Round 24a (docs/phases/24a.md), z24f (main 0fa94fb2, 2026-12-08, 982.9 s, the first night, a leather helmet, no shield,
// health 7.4): go_below had dug its shaft 3 down, a 1x1 hole, and the bot was dropping to its bottom, the roof not yet put up,
// when a creeper at the rim fused 3.2 off (a zombie at the rim too). No shield and no run out of the shaft (0.5 blocks): `past`'s
// dash, whose sprint's jumps in the hole only lifted the bot: into the creeper's sight again (it swelled anew at 984.7 and
// 985.8 s and never went off) and into the reach of the zombie at the rim (a mob's reach is widened sideways, not up: none
// from the rim reaches the bottom of a 3-deep shaft, the top of a jump it does): 7.4 to 3.1 at 985.2 s at y 61.2, dead at 986.6.
// A player at a pit's bottom with nothing to run or jump to stays down and puts the block over his head. So (`pit`,
// CREEPER_PIT=off for the line): no shield, no run out, and the bot in a pit (inPit: no side of the feet's or the head's cell
// open) — no dash and no jump; the block over the head where one is carried and a face is in sight (nightBelow.ts sealOverHead,
// the shaft's own roof), else down where it is, till the blast or the fuse's end; and no way out of their area after it (that
// flight climbs out among them). The drill's `pitrun` (night24a.itest.ts) met the fuse one dig earlier too, the bot at 61 in
// the shaft's third dig: the cell over the head lies at the ground's top with no face in sight, no roof there; stood so, the
// plain flight from the creeper within 6 pillared the bot up into its sight after the meeting (blown, then the zombie). So where
// the roof has no face and the shaft goes one deeper (nightBelow.ts shaftGoesOn), that dig first (go_below's own), then the roof.
// A body rising (a pillar's jump) is read where it lands, not in the pit it leaves.

/** 24a (pure): whether the bot with its feet in the cell `feet` stands in a pit: every side of the feet's and the head's cell a full block (nothing to run or jump to). */
export function inPit(cellAt: CellAt, feet: { x: number; y: number; z: number }): boolean {
  for (const dy of [0, 1]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const c = cellAt(feet.x + dx, feet.y + dy, feet.z + dz);
      if (!c || c.boundingBox !== "block") return false;
    }
  }
  return true;
}

// 15i, the owner's word (2026-12-01, translated): "Have it built in that a creeper is no longer a mob to flee
// from when one has full gear and a shield. One should let it blow up in a controlled way with the shield up; that does
// hardly any damage." In the z15 runs the plain flight from a creeper within 6 (reflexes.ts ALWAYS_FLEE) cut programs
// again and again ("reflex flee: creeper 5.7 blocks away"), and the meeting's run out of its reach left it alive to come
// again. So in the full kit (plainCrowd.ts fullKit: 15 armour points or more, an iron sword or better, a shield; read by
// caution.ts careGearOf, worn-out pieces not counted) a creeper is no flight's: none from one within 6, no weight in the
// group read (reflexes.ts readDanger), no way out of their area after a meeting; when one fuses, the meeting's answer is
// the shield up facing it (answerFuse `stand`), after 8m's step clear of a deep drop along its push
// (stepClearOfTheDrop), and it goes off. Too late for the shield (7l's late dash) and out of the full kit: the line's
// rules. Vanilla: a raised shield facing the blast takes all its hurt once it is up (5 ticks), not its push.
// Measured line against fix: docs/phases/15i.md.
export const creeperKitKnobs = {
  /** 15i: the full kit meets a creeper with the shield, and never runs from one (false: the line's rules). */
  stand: true,
  /** 15i, the measure: "fuse", one hit at it in reach as the meeting begins, then the shield; "none" the round's answer. */
  strike: "none" as "none" | "fuse"
};

/** 15i (pure): whether the creepers are met with the shield and never run from: the knob, and the full kit (`kit`, fullKit's read). */
export function kitMeetsCreepers(kit: boolean): boolean {
  return creeperKitKnobs.stand && kit;
}

// 7l, z1s-s6 (43.4 min, y 2, a shield, a stone sword, health 12.2): three creepers one after another. The reaction met
// one creeper at a time: its run looked at that one only (the run from the third went toward the second), its shield
// faced that one only and came down at its blast, and the tick looks at no fuse while the reaction runs. The second
// one fused 1.2 s before the third's blast, unseen; the reaction ended at the blast, a program started, and the next
// tick met the second with 0.3 s left, too late for the shield's 5 ticks: blown up. What a player does: keeps the
// shield up while any of them fuses, turned to the soonest blast (a shield up blocks at once when turned), runs away
// from all of them, and leaves their area for good rather than dodging one after the other in place.

/** 7l: the reaction's time from the first fuse on (reflexes.ts): the meetings one after another and the way out of their area. */
export const MEET_MS = 30000;
/** 7l: the creepers a run keeps away from: within this of the bot. */
export const CREEPERS_ABOUT = 12;
/** 7l: a creeper this near after the meeting: away from them all (a creeper's follow range is 16). */
export const CREEPER_AREA = 16;
/** 7l: at most this many ways out of their area in one reaction. */
const AWAY_TRIES = 2;

/** 7l: the creepers about the bot within `range`, nearest first, fusing or not. */
export function creepersAbout(bot: Bot, range: number): Array<{ id: number; distance: number }> {
  if (!bot.entity) return [];
  const me = bot.entity.position;
  return Object.values(bot.entities)
    .filter((e) => e.name === "creeper" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0)
    .map((e) => ({ id: e.id, distance: e.position.distanceTo(me) }))
    .filter((c) => c.distance <= range)
    .sort((a, b) => a.distance - b.distance);
}

/** 7l: the other creepers about (all but `id`) as a run sees them. */
function othersOf(bot: Bot, id: number): OtherCreeper[] {
  if (!creeperKnobs.all) return [];
  const fuses = new Map(fusing(bot, 2 * SWELL_KEEPS_WITHIN).map((f) => [f.id, f] as const));
  return creepersAbout(bot, CREEPERS_ABOUT)
    .filter((c) => c.id !== id)
    .map((c) => {
      const p = bot.entities[c.id].position;
      const f = fuses.get(c.id);
      return { x: p.x, y: p.y, z: p.z, fusing: !!f, powered: f?.powered };
    });
}

/** 7l: the soonest blast of the creepers fusing within reach of it (its blast's and a block), but `except`; null when none. */
function soonestBlast(bot: Bot, except?: number): Fuse | null {
  return fusing(bot, 2 * SWELL_KEEPS_WITHIN).find((f) => f.id !== except && f.distance <= (f.powered ? 2 * BLAST_REACH : BLAST_REACH) + 1) ?? null;
}

/** 7l: blasts this near after the soonest one are faced together (a turn between two blasts a tick apart is too late). */
const TOGETHER_MS = 700;
/**
 * 7l: a facing between them only while it leaves each this far inside the shield's 90 degrees (the server test: three
 * on three sides, faced between east and west at 90 each, the first came through, 12 lost); else the soonest faced,
 * and the next at its blast with the shield still up.
 */
const COVER_WITHIN = (75 * Math.PI) / 180;

/**
 * 7l: the facing that covers the most of these yaws (mineflayer's, radians) for a raised shield, which blocks within 90
 * degrees of the facing (pure): the one with the least of the largest turn to any of them; of facings as good, the
 * one nearest the first (the soonest blast). Looked at: each yaw, the middle of each two, and 5 degree steps.
 */
export function coverYaw(yaws: readonly number[]): number {
  if (yaws.length === 0) return 0;
  const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
  const candidates = [...yaws];
  for (let k = 0; k < 72; k++) candidates.push((k * Math.PI) / 36);
  // The middle of each two (both ways round): the best facing is the middle of the narrowest arc holding them all.
  for (let i = 0; i < yaws.length; i++) {
    for (let j = i + 1; j < yaws.length; j++) {
      const mid = yaws[i] + wrap(yaws[j] - yaws[i]) / 2;
      candidates.push(mid, mid + Math.PI);
    }
  }
  let best = yaws[0];
  let bestWorst = Infinity;
  let bestFirst = Infinity;
  for (const c of candidates) {
    const worst = Math.max(...yaws.map((y) => Math.abs(wrap(y - c))));
    const first = Math.abs(wrap(yaws[0] - c));
    if (worst < bestWorst - 1e-6 || (Math.abs(worst - bestWorst) <= 1e-6 && first < bestFirst)) {
      best = c;
      bestWorst = worst;
      bestFirst = first;
    }
  }
  return wrap(best);
}

/** 7l: the blasts to face now: the soonest within reach and those due within TOGETHER_MS of it, soonest first. */
function blastsToFace(bot: Bot): Fuse[] {
  if (!creeperKnobs.all) return [];
  const within = fusing(bot, 2 * SWELL_KEEPS_WITHIN).filter((f) => f.distance <= (f.powered ? 2 * BLAST_REACH : BLAST_REACH) + 1);
  return within.length === 0 ? [] : within.filter((f) => f.msLeft <= within[0].msLeft + TOGETHER_MS);
}

/** The shield's state across the meetings of one reaction: up from one to the next, not lowered between (7l). */
interface ShieldState {
  raised: boolean;
  /** 24a: met down in a pit (creeperKnobs.pit): no way out of their area after it. */
  pit?: boolean;
}

/**
 * Meets a creeper fusing (the reaction "creeper_blast"): the run out when it gets out in time, else the
 * shield up facing it until the blast or the end of its swell; without a shield the run as far as it gets.
 * 7l: then the next one fusing within 7, at once, the shield still up; then, with creepers still about, away from
 * them (`away`, the reflexes' flight), cut to meet one that fuses meanwhile. What happened, in words (each meeting,
 * the health before and after).
 */
export async function meetCreeper(ctx: ActionContext, id: number, options: { flee?: (ctx: ActionContext) => Promise<string>; away?: (ctx: ActionContext) => Promise<string>; stand?: boolean } = {}): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  if (!bot.entities[id]) return "the creeper is gone";
  const shield = carriesShield(bot);
  // The shield into the off hand at once, whatever comes (a swap of a tick or two).
  const ready = shield && !shieldInOffHand(bot) ? readyShield(bot).catch(() => false) : Promise.resolve(shield);
  const state: ShieldState = { raised: false };
  const parts: string[] = [];
  let current: number | null = id;
  let aways = 0;
  let meetings = 0;
  try {
    while (current !== null && Date.now() - t0 < MEET_MS) {
      meetings += 1;
      const began = Date.now();
      const part = await meetOne(ctx, current, { shield, ready, state, flee: options.flee, stand: options.stand === true });
      parts.push(meetings > 1 ? `the next (${part})` : part);
      // A meeting that came to nothing at once (it was gone, no shield could go up) waits a tick before the next look.
      if (Date.now() - began < TICK) await sleep(ctx, TICK);
      current = null;
      if (!creeperKnobs.all) break;
      const next = fuseToMeet(bot);
      if (next) {
        current = next.id;
        continue;
      }
      // 15i: the full kit (`stand`) leaves the creepers still about be: the next one that fuses is met with the shield.
      if (!creeperKnobs.away || !options.away || aways >= AWAY_TRIES || options.stand || state.pit) break;
      const about = creepersAbout(bot, CREEPER_AREA);
      if (about.length === 0) break;
      aways += 1;
      if (state.raised) bot.deactivateItem();
      state.raised = false;
      const away = await awayFromCreepers(ctx, options.away);
      parts.push(`${about.length} creeper${about.length === 1 ? "" : "s"} still about (nearest ${about[0].distance.toFixed(1)}): away from them, ${away.text}`);
      if (away.fuse !== null) current = away.fuse;
    }
  } finally {
    if (state.raised) bot.deactivateItem();
    state.raised = false;
    bot.clearControlStates();
  }
  const lost = Math.max(0, Math.round((health0 - bot.health) * 10) / 10);
  return `${parts.join("; then ")}; ${lost} health lost (${Math.round(health0)} to ${Math.round(bot.health)})`;
}

/** One creeper met (6j, 7a), the others about kept in mind (7l). Its words, with what it lost. */
async function meetOne(ctx: ActionContext, id: number, m: { shield: boolean; ready: Promise<boolean>; state: ShieldState; flee?: (ctx: ActionContext) => Promise<string>; stand?: boolean }): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  const entity = bot.entities[id];
  if (!entity) return "the creeper is gone";
  if (struckDead(bot, id)) return "the creeper is dead";
  const sprinting = bot.food > 6;
  const fuse = fusing(bot).find((f) => f.id === id);
  // 7l: a run is in time for the soonest blast about, not this one's only.
  const other = creeperKnobs.all ? soonestBlast(bot, id) : null;
  const msLeft = Math.min(fuse?.msLeft ?? FUSE_TICKS * TICK, other?.msLeft ?? Infinity);
  const others = othersOf(bot, id);
  const run = bestRun(cellsOf(bot), bot.entity.position, entity.position, outOf(fuse?.powered), others);
  let answer = answerFuse(msLeft, run, sprinting, m.shield, m.stand === true);
  note(bot, { meet: id, ...(m.stand ? { stand: true } : {}), distance: fuse?.distance, msLeft, run: run ? { blocks: run.blocks, jumps: run.jumps, ms: Math.round(runMs(run, sprinting)) } : null, answer: answer.what, shield: m.shield, ...(others.length ? { others: others.map((o) => `${Math.round(Math.hypot(o.x - bot.entity.position.x, o.y - bot.entity.position.y, o.z - bot.entity.position.z) * 10) / 10}${o.fusing ? " fusing" : ""}`) } : {}) });
  bot.pathfinder?.setGoal(null);
  bot.clearControlStates();
  let how = "";
  const gone = (): boolean => !bot.entities[id] || !bot.entities[id].isValid;
  // 7l: the soonest blast within reach too soon for a shield to come up (none up yet) and for a run: the late dash.
  const soonest = creeperKnobs.all ? soonestBlast(bot) : fuse ?? null;
  if (creeperKnobs.late && soonest && soonest.msLeft < SHIELD_LEAD_MS && !(m.state.raised && handRaised(bot)) && bot.entities[soonest.id]) {
    if (bot.usingHeldItem || handRaised(bot) || m.state.raised) bot.deactivateItem();
    m.state.raised = false;
    how = await lateDash(ctx, soonest.id, soonest.msLeft);
    const lost = Math.max(0, Math.round((health0 - bot.health) * 10) / 10);
    note(bot, { met: id, answer: "late", lost, health: bot.health, seconds: Math.round((Date.now() - t0) / 100) / 10, gone: gone() });
    return `${how}; ${lost} lost`;
  }
  // 7l (z1t-s5, de4fbd6 at 5.07 min: no shield, no straight way out on a shore, the flight's walk 6 blocks in 5 s by
  // the creeper, 16.7 lost): a straight sprint by it and on where one gets out (measured on the shore, 3 reps each: the
  // sprint's jumps by it 0.5 lost, the flight 3.1, a hit and the run to the wall 1.2 off 3.8, standing 13.2, into the
  // water 12.6, a hit and into the water 6.8); else the hit with what is in hand and the dash the best open way, never
  // toward it (lateDash), not the flight's walk by it; the flight only where no step leads away.
  // 24a (creeperKnobs.pit): no shield and no run out at a pit's bottom: down, the block over the head.
  const feetY = !bot.entity.onGround && bot.entity.velocity.y > 0 ? Math.ceil(bot.entity.position.y) : Math.floor(bot.entity.position.y + 0.01);
  const pit = answer.what === "run_anyway" && !answer.run?.out && !m.shield && creeperKnobs.pit && inPit(cellsOf(bot), { x: Math.floor(bot.entity.position.x), y: feetY, z: Math.floor(bot.entity.position.z) });
  const past = !pit && answer.what === "run_anyway" && !answer.run?.out && creeperKnobs.past ? bestRun(cellsOf(bot), bot.entity.position, entity.position, outOf(fuse?.powered), others, { past: true }) : null;
  // cell1 (ownCell.ts, docs/phases/cell1.md; the owner's word of 2026-12-14: "Yes, hit the creeper anyway ... but maybe he has
  // little health and dies after one hit"): the creeper fuses in the bot's own cell and no run gets out of its blast
  // (no step leads away, or a pit's bottom; no sprint by it): struck where the bot stands. Without a shield in place of the
  // pit's roof and the line's flight (a roof over a creeper inside the pit keeps nothing off), after 8m's step clear of a
  // drop; with one, after that step and until the shield's lead, then the shield up facing it as ever (below). Never where a
  // run gets out: `shut` asks for no run at all.
  const feetCell = { x: Math.floor(bot.entity.position.x), y: feetY, z: Math.floor(bot.entity.position.z) };
  const shut = (!run || inPit(cellsOf(bot), feetCell)) && !past?.out && !(answer.what === "run");
  const cellStrike = creeperStruckInCell({ feet: feetCell, creeper: { x: entity.position.x, y: entity.position.y, z: entity.position.z, height: entity.height ?? 1.7 }, fusing: !!fuse, shut });
  if (cellStrike && answer.what !== "shield") {
    if (bot.usingHeldItem || handRaised(bot) || m.state.raised) bot.deactivateItem();
    m.state.raised = false;
    // 24a's pit rule after the meeting holds as at the roof: no way out of their area (that flight climbs out among them).
    if (pit) m.state.pit = true;
    // 8m, the owner's rule: no stand where the blast's push carries the bot over a deep drop; the step clear of it first
    // where there is time (none in a pit). Moved out of the cell, the strikes end at once ("it is out of the cell").
    const step = await stepClearOfTheDrop(ctx, id, m.state, false);
    const struck = await strikeCreeperInCell(ctx, id, 0);
    how = [step, struck].filter(Boolean).join("; then ");
  } else if (pit) {
    if (bot.usingHeldItem || handRaised(bot) || m.state.raised) bot.deactivateItem();
    m.state.raised = false;
    m.state.pit = true;
    how = `no shield and no way out of the pit: ${await downInPit(ctx, id, msLeft)}`;
  } else if (past?.out) {
    if (bot.usingHeldItem || handRaised(bot) || m.state.raised) bot.deactivateItem();
    m.state.raised = false;
    const outcome = await sprintOut(ctx, id, past, false, true);
    how = `no straight way out and no shield: the sprint by it (${past.blocks} blocks); ${outcome.text}`;
    how += andThen(await stepClearOfTheDrop(ctx, id, m.state, false));
  } else if (answer.what === "run_anyway" && !answer.run?.out && creeperKnobs.past && answer.run) {
    how = `no straight way out and no shield: ${await lateDash(ctx, id, msLeft, false)}`;
  } else if (answer.what === "run_anyway" && !answer.run?.out && m.flee) {
    // No shield and no straight run out: the line's flight, which runs through or past the mobs (the owner's
    // rule; on the line, server 4: out of a pocket past the creeper 3 of 3, nothing lost, where the run back
    // into the pocket lost 12).
    how = `no straight way out and no shield: the flight; ${await m.flee(ctx)}`;
  } else if (answer.what === "run" || answer.what === "run_anyway") {
    const r = answer.run;
    // No sprint with a shield up (a player's raised shield slows it to a crawl): one the guard had up comes down.
    if (bot.usingHeldItem || handRaised(bot) || m.state.raised) bot.deactivateItem();
    m.state.raised = false;
    const outcome = await sprintOut(ctx, id, r, m.shield);
    how = outcome.text;
    if (outcome.shield) answer = { what: "shield" };
    else how += andThen(await stepClearOfTheDrop(ctx, id, m.state, false));
  }
  if (answer.what === "shield") {
    // 8m, the owner's rule: the shield's stance not where the blast's push carries the bot over a deep drop.
    const step = await stepClearOfTheDrop(ctx, id, m.state, true);
    // 15i, the measure (creeperKitKnobs.strike): one hit as the meeting begins, then the shield.
    // cell1: the creeper in the bot's own cell with no run out: struck until the shield's lead (strikeCreeperInCell), then the shield.
    let struck = m.stand && creeperKitKnobs.strike === "fuse" ? await strikeAtFuse(ctx, id, m.state) : "";
    if (!struck && cellStrike) {
      if (bot.usingHeldItem || handRaised(bot) || m.state.raised) bot.deactivateItem();
      m.state.raised = false;
      struck = await strikeCreeperInCell(ctx, id, SHIELD_LEAD_MS + 2 * TICK);
    }
    const before = [how, step, struck].filter(Boolean).join("; then ");
    how = `${before}${before ? "; then " : ""}${await shieldUp(ctx, id, m)}`;
  }
  const lost = Math.max(0, Math.round((health0 - bot.health) * 10) / 10);
  note(bot, { met: id, answer: answer.what, ...(pit ? { pit: true } : {}), lost, health: bot.health, seconds: Math.round((Date.now() - t0) / 100) / 10, gone: gone() });
  return `${how}; ${lost} lost`;
}

/**
 * 24a (creeperKnobs.pit): down at the pit's bottom, no keys: landed first (a block over the head of a body still dropping
 * would go into its own box), then the block over the head (nightBelow.ts sealOverHead), then still till the blast, the
 * fuse's end (it fuses no more) or msLeft and LATE_DASH_PAST_MS. Its words.
 */
async function downInPit(ctx: ActionContext, id: number, msLeft: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  bot.pathfinder?.setGoal(null);
  bot.clearControlStates();
  await waitFor(ctx, () => bot.entity.onGround, 500, 25);
  const { SEALED, digOneDown, sealOverHead, sealReady, shaftGoesOn } = await import("./nightBelow");
  let dug = "";
  const feet = bot.entity.position.floored();
  if (!sealReady(bot) && shaftGoesOn(cellsOf(bot), { x: feet.x, y: feet.y, z: feet.z })) {
    try {
      await digOneDown(ctx);
      await waitFor(ctx, () => bot.entity.onGround, 500, 25);
      dug = `dug one down to ${Math.floor(bot.entity.position.y + 0.01)} (no face for the roof where it stood); `;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      dug = `the dig one down failed (${error instanceof Error ? error.message.slice(0, 80) : String(error)}); `;
    }
  }
  const roof = `${dug}${await sealOverHead(ctx)}`;
  const until = t0 + msLeft + LATE_DASH_PAST_MS;
  const still = (): boolean => !!bot.entities[id]?.isValid && fusing(bot).some((f) => f.id === id);
  while (Date.now() < until && still()) await sleep(ctx, TICK);
  const went = !bot.entities[id]?.isValid ? "it went off" : still() ? "it had not gone off yet" : "it fuses no more";
  return `no jump; ${SEALED.test(roof) ? roof : `${roof}; stayed down`}, ${went}`;
}

/**
 * The shield up facing the blast until no creeper about fuses within its reach and this one is back to nothing (6j,
 * 7a). 7l: faced to the soonest blast of all those fusing within reach, turned to the next at the blast with the
 * shield still up (a shield up blocks as soon as it faces the blast).
 */
async function shieldUp(ctx: ActionContext, id: number, m: { ready: Promise<boolean>; state: ShieldState }): Promise<string> {
  const { bot } = ctx;
  const ok = await m.ready;
  if (!ok && !shieldInOffHand(bot)) return "no shield could be put in the off hand";
  bot.clearControlStates();
  const gone = (): boolean => !bot.entities[id] || !bot.entities[id].isValid;
  const target = (): Entity | undefined => {
    const f = creeperKnobs.all ? soonestBlast(bot) : null;
    return (f && bot.entities[f.id]) || bot.entities[id];
  };
  // The look toward it sent every tick, changed or not (a hair to either side by turns): mineflayer sends no
  // look while its own stays the same, and a use packet's rotation (another's raise) stayed at the server so,
  // turned from the creeper, while the client faced it (7a).
  let side = 1;
  const face = async (): Promise<void> => {
    side = -side;
    // 7l: two or more blasts due together: the facing that covers them all (coverYaw), level, where it does with room.
    const together = blastsToFace(bot).map((f) => bot.entities[f.id]).filter((e): e is Entity => !!e?.position);
    if (together.length >= 2) {
      const me = bot.entity.position;
      const yaws = together.map((e) => Math.atan2(-(e.position.x - me.x), -(e.position.z - me.z)));
      const yaw = coverYaw(yaws);
      if (Math.max(...yaws.map((y) => Math.abs(Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw))))) <= COVER_WITHIN) {
        await bot.look(yaw + side * LOOK_HAIR, 0, true).catch(() => undefined);
        return;
      }
    }
    const e = target();
    if (!e?.position) return;
    const d = e.position.offset(0, (e.height ?? 1.7) * 0.5, 0).minus(bot.entity.position.offset(0, (bot.entity as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62, 0));
    await bot.look(Math.atan2(-d.x, -d.z) + side * LOOK_HAIR, Math.atan2(d.y, Math.hypot(d.x, d.z)), true).catch(() => undefined);
  };
  await face();
  if (!(m.state.raised && handRaised(bot))) bot.activateItem(true);
  m.state.raised = true;
  const upAt = Date.now();
  let raisedAt = upAt;
  let again = 0;
  const faced = new Set<number>([id]);
  // Up until it goes off (gone) or stops swelling and is back to nothing, at most its fuse and a second; 7l: and while
  // another fuses within reach, each new one its fuse and a second more.
  let limit = Date.now() + FUSE_TICKS * TICK + 1500;
  const mine = (): boolean => {
    if (gone()) return false;
    if (fusing(bot).some((x) => x.id === id)) return true;
    const s = swellsOf(bot).get(id);
    return !!s && swellAt(s, Date.now()) > 0;
  };
  while (Date.now() < limit) {
    const other = creeperKnobs.all ? soonestBlast(bot, id) : null;
    if (!mine() && !other) break;
    if (other && !faced.has(other.id)) {
      faced.add(other.id);
      limit = Math.max(limit, Date.now() + other.msLeft + 1000);
    }
    await face();
    // Down at the server (something lowered it): up again, toward it (the use carries the look).
    if (!handRaised(bot) && Date.now() - raisedAt >= RAISE_AGAIN_MS) {
      bot.activateItem(true);
      raisedAt = Date.now();
      again += 1;
    }
    await sleep(ctx, TICK);
  }
  const ended = `${gone() ? "it went off" : "it stopped swelling"}${faced.size > 1 ? `, and ${faced.size - 1} more fusing about met with it` : ""}${again > 0 ? ` (raised again ${again} time${again === 1 ? "" : "s"})` : ""}`;
  // The blast's damage and push come with the explosion's packets: a moment for them before it is lowered.
  if (gone()) await sleep(ctx, 150).catch(() => undefined);
  return `the shield up ${((Date.now() - upAt) / 1000).toFixed(1)} s facing it, ${ended}`;
}

/**
 * 15i, the measure (creeperKitKnobs.strike "fuse"): one hit at the fusing creeper in reach with what is in hand, a shield
 * up lowered first, while the shield still comes up in time after it (SHIELD_LEAD_MS and two ticks left). Words, or "".
 */
async function strikeAtFuse(ctx: ActionContext, id: number, state: ShieldState): Promise<string> {
  const { bot } = ctx;
  const e = bot.entities[id];
  const f = fusing(bot).find((x) => x.id === id);
  if (!e?.position || !f || f.msLeft < SHIELD_LEAD_MS + 2 * TICK || !entityInReach(bot, e).ok) return "";
  if (bot.usingHeldItem || handRaised(bot) || state.raised) bot.deactivateItem();
  state.raised = false;
  await bot.lookAt(e.position.offset(0, (e.height ?? 1.7) * 0.5, 0), true).catch(() => undefined);
  bot.attack(e);
  return `struck it once (${f.distance.toFixed(1)} off, ${(f.msLeft / 1000).toFixed(1)} s left)`;
}

/** 7l: the late dash goes on this long past the blast's time (the estimate is the client's, a tick or two off). */
const LATE_DASH_PAST_MS = 250;

/**
 * 8m (z4a-s1, 19.49 min, "doomed to fall": 27 into a cave, the line 05dbfd9). The runs here press their keys between
 * two ticks, and the step guard (nav.ts keepStepsOnTheirLanding) weighs keys after a tick, on the ground: the sprint
 * by it pressed forward, sprint and the jump on a perch over a drop, the next tick took off before the guard looked,
 * the body slid along a wall off the run's line, and the jump came down over the drop. Here the keys just pressed are
 * weighed by the guard's own check (`guard`, one of keepStepsOnTheirLanding's) before the tick that moves the body, on
 * the ground (in the air nothing a key does changes where it lands much). True when it let go of forward: a drop that
 * hurts where the step goes, every key let go (the guard's own), the run's end at the rim.
 */
export function heldAtTheRim(bot: Bot, guard: () => void): boolean {
  if (bot.controlState.forward && bot.entity?.onGround) guard();
  return !bot.controlState.forward;
}

/**
 * 8m: the step guard's check for the runs here (in the reaction its fight rules: no landing deeper than FIGHT_LANDING).
 * The reaction presses no sneak: one held is the drift's hold (nav.ts holdTheDriftAtEdges, let go by it once a key is
 * down), weighed past as the body's own guard weighs past it.
 */
export function runGuard(bot: Bot): () => void {
  return keepStepsOnTheirLanding(bot, () => FIGHT_LANDING, () => true);
}

/** Words that follow others ("; then ..."), or none. */
const andThen = (words: string): string => (words ? `; then ${words}` : "");

/**
 * 8m, the owner's rule at the creeper reaction's own moments (the shield's stance; the end of a run that did not get
 * out of its reach): this creeper fusing within its reach, and its push carrying the bot over a deep drop
 * (blastPushesOver): the walk to the nearest stand clear of it (clearStand), when there is time for it before the blast
 * (and for the shield's raise after it, `shield`): no sprint, no jump, the keys weighed each turn (heldAtTheRim), a
 * shield up lowered first (a raised shield slows the walk to a crawl). Words, or "" when its push carries it over none.
 */
async function stepClearOfTheDrop(ctx: ActionContext, id: number, state: ShieldState, shield: boolean): Promise<string> {
  const { bot } = ctx;
  const e = bot.entities[id];
  const f = fusing(bot).find((x) => x.id === id);
  if (!e?.position || !f || !bot.entity?.onGround) return "";
  if (f.distance > (f.powered ? 2 * BLAST_REACH : BLAST_REACH)) return "";
  const lookup: CellLookup = (p) => {
    const b = bot.blockAt(p);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const start = bot.entity.position.clone();
  if (!blastPushesOver(lookup, start, e.position, bot.health)) return "";
  const to = clearStand(lookup, start, e.position, bot.health);
  if (!to) return `its push would carry the bot over a deep drop, and no stand within ${CLEAR_STAND_LOOK} is clear of it`;
  const blocks = Math.hypot(to.x - start.x, to.z - start.z);
  const other = creeperKnobs.all ? soonestBlast(bot, id) : null;
  const msLeft = Math.min(f.msLeft, other?.msLeft ?? Infinity);
  const lead = shield ? SHIELD_LEAD_MS : 0;
  if (START_MS + (blocks / WALK) * 1000 + lead > msLeft) return `its push would carry the bot over a deep drop; no time for the ${blocks.toFixed(1)} blocks to a stand clear of it`;
  if (bot.usingHeldItem || handRaised(bot) || state.raised) bot.deactivateItem();
  state.raised = false;
  const guard = runGuard(bot);
  const until = Date.now() + msLeft - lead;
  const yawTo = (): number => Math.atan2(-(to.x - bot.entity.position.x), -(to.z - bot.entity.position.z));
  let held = false;
  await bot.look(yawTo(), 0, true).catch(() => undefined);
  try {
    for (;;) {
      const p = bot.entity.position;
      if (Math.hypot(to.x - p.x, to.z - p.z) < 0.2 || Date.now() >= until || !bot.entities[id]?.isValid) break;
      const yaw = yawTo();
      if (Math.abs(Math.atan2(Math.sin(bot.entity.yaw - yaw), Math.cos(bot.entity.yaw - yaw))) > 0.05) void bot.look(yaw, 0, true).catch(() => undefined);
      bot.setControlState("forward", true);
      if (heldAtTheRim(bot, guard)) {
        held = true;
        break;
      }
      await sleep(ctx, TICK);
    }
  } finally {
    bot.setControlState("forward", false);
  }
  const moved = Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z);
  return `its push would carry the bot over a deep drop: ${moved.toFixed(1)} of the ${blocks.toFixed(1)} blocks to a stand clear of it${held ? " (held at a rim)" : ""}`;
}

/**
 * 7l, too late for the shield (it blocks 5 ticks after the raise) and for a run out: the one at hand struck with what
 * is in hand (its knockback carries it off: a blast further off hurts less), then the sprint's jump straight away, the
 * best open way (bestRun's, never toward another), until the blast or a little past its time. Measured (creepers7l
 * "late", easy, a lit creeper 0.8 off with 6 ticks left, 3 reps each): the shield alone lost 18.5, a hit and the
 * shield 13.8, a hit and a step back 11.5, the sprint's jump alone 12.1, a hit and the sprint's jump 9.2.
 */
async function lateDash(ctx: ActionContext, id: number, msLeft: number, late = true): Promise<string> {
  const { bot } = ctx;
  const e = bot.entities[id];
  if (!e?.position) return "the creeper is gone";
  const t0 = Date.now();
  const d0 = e.position.distanceTo(bot.entity.position);
  let hit = false;
  if (entityInReach(bot, e).ok) {
    await bot.lookAt(e.position.offset(0, (e.height ?? 1.7) * 0.5, 0), true).catch(() => undefined);
    bot.attack(e);
    hit = true;
  }
  const run = bestRun(cellsOf(bot), bot.entity.position, e.position, SAFE_AT, othersOf(bot, id));
  const away = Math.atan2(-(bot.entity.position.x - e.position.x), -(bot.entity.position.z - e.position.z));
  const yaw = run?.yaw ?? away;
  await bot.look(yaw, 0, true).catch(() => undefined);
  bot.setControlState("forward", true);
  bot.setControlState("sprint", bot.food > 6);
  bot.setControlState("jump", true);
  // 8m: the dash's keys weighed before the tick that moves the body (the step guard weighs its landings after that).
  const held = heldAtTheRim(bot, runGuard(bot));
  try {
    const until = t0 + msLeft + LATE_DASH_PAST_MS;
    while (Date.now() < until && bot.entities[id]?.isValid) await sleep(ctx, TICK);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
    bot.setControlState("jump", false);
  }
  const went = bot.entities[id]?.isValid ? "it had not gone off yet" : "it went off";
  return `${late ? "too late for the shield" : "the dash"} (${Math.round(msLeft)} ms left, ${d0.toFixed(1)} off): ${hit ? "struck it, then " : ""}${held ? "no sprint's jump away (held at a rim over a drop that hurts)" : `the sprint's jump away${run ? "" : " straight from it"}`}, ${went}`;
}

/**
 * 7l: away from the creepers about (the reflexes' flight, `away`), cut the moment one fuses within 7: its id then, to
 * meet it in the same reaction.
 */
async function awayFromCreepers(ctx: ActionContext, away: (ctx: ActionContext) => Promise<string>): Promise<{ text: string; fuse: number | null }> {
  const { bot } = ctx;
  const inner = new AbortController();
  const onAbort = (): void => inner.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  let fuse: number | null = null;
  const watch = setInterval(() => {
    const f = fuseToMeet(bot);
    if (f && fuse === null) {
      fuse = f.id;
      inner.abort(`a creeper fusing ${f.distance.toFixed(1)} blocks away`);
    }
  }, TICK);
  try {
    const text = await away({ ...ctx, signal: inner.signal });
    return { text, fuse };
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    if (fuse !== null) return { text: `cut: a creeper fusing`, fuse };
    return { text: error instanceof Error ? error.message : String(error), fuse: null };
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", onAbort);
    bot.pathfinder?.setGoal(null);
    bot.clearControlStates();
  }
}

/**
 * The sprint out along `run` (its yaw), jumping a step up as it comes, until beyond OUT_AT of the creeper,
 * blocked (no headway for 300 ms) or, with a shield, behind its time: then `shield` is true for the
 * caller to raise it. Without a run (none found) the way straight away from it. 7l: behind the time of the
 * soonest blast about too (another fusing within reach); `leap`, the sprint's jumps all the way.
 * 8m: its keys weighed before the tick that moves the body (heldAtTheRim); held at a rim, the run ends there, the
 * shield up if carried, as at the end of the ground looked at.
 */
async function sprintOut(ctx: ActionContext, id: number, run: Run | null, shield: boolean, leap = false): Promise<{ text: string; shield: boolean }> {
  const { bot } = ctx;
  const creeper = (): Entity | undefined => bot.entities[id];
  const start = bot.entity.position.clone();
  if (!run) return { text: "no step to run on", shield };
  const yaw = run.yaw;
  await bot.look(yaw, 0, true).catch(() => undefined);
  bot.setControlState("forward", true);
  bot.setControlState("sprint", bot.food > 6);
  let lastGain = Date.now();
  let lastPos = start.clone();
  const t0 = Date.now();
  const guard = runGuard(bot);
  const atRim = (d: number): { text: string; shield: boolean } => {
    const ran = Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z);
    return { text: `ran ${ran.toFixed(1)} blocks, held at a rim (a drop that hurts where the step goes), ${d.toFixed(1)} from it`, shield };
  };
  try {
    for (;;) {
      const e = creeper();
      if (!e || !e.isValid) return { text: `ran ${start.distanceTo(bot.entity.position).toFixed(1)} blocks; it went off`, shield: false };
      const d = e.position.distanceTo(bot.entity.position);
      const other = creeperKnobs.all ? soonestBlast(bot, id) : null;
      if (d >= OUT_AT && !other) return { text: `ran ${start.distanceTo(bot.entity.position).toFixed(1)} blocks in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${d.toFixed(1)} from it`, shield: false };
      // The end of the safe ground looked at: no further; the shield up if carried (past its reach it costs nothing).
      if (Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z) >= run.room) {
        return { text: `ran ${start.distanceTo(bot.entity.position).toFixed(1)} blocks, as far as the ground allows, ${d.toFixed(1)} from it`, shield };
      }
      // The run's way, whatever turned the bot meanwhile (the forward key goes where it looks).
      if (Math.abs(Math.atan2(Math.sin(bot.entity.yaw - yaw), Math.cos(bot.entity.yaw - yaw))) > 0.05) void bot.look(yaw, 0, true).catch(() => undefined);
      // A block a step up ahead: the jump (the sprint jump is as fast as the sprint).
      const p = bot.entity.position;
      const ahead = bot.blockAt(new Vec3(Math.floor(p.x - Math.sin(yaw) * 0.8), Math.floor(p.y + 0.01), Math.floor(p.z - Math.cos(yaw) * 0.8)));
      // 8m: forward let go by the step guard on a tick of its own (a drop that hurts ahead): the run ends at the rim,
      // nothing pressed again (z4a-s1 on the server: the jump pressed again at the rim, the body jumped on in place with
      // its speed toward the drop).
      if (!bot.controlState.forward) return atRim(d);
      // 7l, `leap`: the sprint's jumps all the way (a sprint's jump carries further than its steps: 10 blocks in 1.45 s by it).
      bot.setControlState("jump", leap || (!!ahead && ahead.boundingBox === "block" && bot.entity.onGround));
      if (heldAtTheRim(bot, guard)) return atRim(d);
      if (p.distanceTo(lastPos) >= 0.15) {
        lastGain = Date.now();
        lastPos = p.clone();
      }
      // 7l: another creeper on the way, not fusing yet (the way toward it is its fuse): no further, the shield.
      if (shield && creeperKnobs.all) {
        const inWay = creepersAbout(bot, 3.5).find((c) => {
          if (c.id === id) return false;
          const q = bot.entities[c.id].position;
          return ((q.x - p.x) * -Math.sin(yaw) + (q.z - p.z) * -Math.cos(yaw)) > 0.4 * c.distance;
        });
        if (inWay) return { text: `ran ${start.distanceTo(p).toFixed(1)} blocks, another creeper ${inWay.distance.toFixed(1)} ahead on the way`, shield: true };
      }
      const f = fusing(bot).find((x) => x.id === id);
      if (shield && (f || other)) {
        // Behind its time: what is left of the run from here does not get out with the lead to spare (7l: out of the
        // reach of the others fusing too, before the soonest blast of all).
        const left = bestRun(cellsOf(bot), p, e.position, outOf(f?.powered), othersOf(bot, id));
        const blocked = Date.now() - lastGain > 300;
        const msLeft = Math.min(f?.msLeft ?? Infinity, other?.msLeft ?? Infinity);
        // Out of its reach already: run on (to where its swell stops), nothing to fall behind.
        const safe = d >= (f?.powered ? 2 * BLAST_REACH : BLAST_REACH) + 0.3 && !other;
        if (!safe && (blocked || !left?.out || runMs(left, bot.food > 6) - START_MS > msLeft - SHIELD_LEAD_MS)) {
          const why = other && (!f || other.msLeft < f.msLeft) ? `another creeper fusing ${other.distance.toFixed(1)} off with ${(other.msLeft / 1000).toFixed(1)} s left` : `${d.toFixed(1)} from it with ${((f?.msLeft ?? 0) / 1000).toFixed(1)} s left`;
          return { text: `ran ${start.distanceTo(p).toFixed(1)} blocks, ${why}${blocked ? " (held up)" : ""}`, shield: true };
        }
      }
      if (!f && !other) {
        const s = swellsOf(bot).get(id);
        if (!s || swellAt(s, Date.now()) <= 0) return { text: `ran ${start.distanceTo(p).toFixed(1)} blocks; it stopped swelling`, shield: false };
      }
      if (Date.now() - t0 > FUSE_TICKS * TICK + 1500) return { text: `ran ${start.distanceTo(p).toFixed(1)} blocks`, shield: false };
      await sleep(ctx, TICK);
    }
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
    bot.setControlState("jump", false);
  }
}
