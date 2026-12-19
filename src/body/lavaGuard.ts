// Round 11j, the owner's word (2026-11-26, translated): "A bot should never simply walk into lava; short of wanting to
// kill itself there is never a reason for it. So with its normal movements this must really never happen."
//
// One last line under every movement, whoever steers it (the pathfinder, a reflex's walk, a program's keys): the keys the
// steering sets are its INTENDED keys (what bot.setControlState, bot.controlState and bot.getControlState read and write);
// the keys the physics moves the body by are decided here, at the end of every physics tick (after every listener of the
// tick) and at once when the intended keys or the look change between two ticks. With the body's own physics
// (prismarine-physics, as mineflayer moves the bot) the next tick is followed with the intended keys and every key let go
// after it, sneak held, until the body is at rest (on the ground and still, in water, LOOK_TICKS at most: a fall is followed
// to its landing). When that way touches lava (the server's own test, what burns: lavaedge1, the box in a lava cell by more
// than 1.0E-5 and under its top, on its path from tick to tick, kept a hair of 0.01 off; flowing lava by its own height), the intended keys still go when the move they begin stays off lava
// carried on (the follow-through: held FOLLOW_TICKS and through a fall to its landing; a planned simple jump's flight held to
// its landing, and since 12k a planned long one's the jumps' rules allow, not over lava; the run-up to the plugin's planned
// jump with the jump at the rim), and the guard then holds that move if the
// steering turns from it or lets go in it (the commitment). Else the physics gets every key let go with sneak (vanilla's
// sneak stops at an edge), else the keys that slow the body against its way, else, when nothing keeps it off, the keys as
// the steering has them (decide). A way that ends in a fall that kills (onto ground, into the void) is held back the same,
// but for a drop the body announced (drops.ts takeDrop).
//
// So the body always moves on a way followed to rest without lava from the tick before: a jump's take-off goes when its
// flight lands with its keys let go after it, or for the plugin's planned simple jump (12k: or long one, as decide says) with
// them held (then held by the guard); in a flight or a fall the keys are let go, or the committed move held, before the way
// turns into lava (a plan
// replaced in the flight, 11e's z10t-s6). A player's means only: keys and the look, never a speed or a place written.
//
// Not the guard's (named, exceptNow): the body in lava now, and escape_lava steering while the body was in lava within
// ESCAPE_GRACE_MS (getting out of lava is that reaction's: its walk, swim and pearl; a swim's surfacing between two cells is
// its own; once out for longer its walks are guarded again: never back into lava); a push under way (a velocity the server
// sent the bot of PUSH_SPEED or more, a blast: 10v, 10z, 11d own those, and keys cannot stop them); riding (a boat steers
// itself); dead; what is told on purpose (allowLavaTouch); LAVA_GUARD=off (for measuring).
// 12i (z11g-s8): but a push the steering does not steer in that would carry the body into lava or a fall that kills, where
// the keys against it keep it off (the air's 0.02 a tick against a small knock-back): those keys (pushBrake).
// 14a (z13k-s2), the owner's word (2026-11-29): the guard holds back too a jump or fall that does not kill but costs more than
// half of the full health (more than 10 of FULL_HEALTH 20, by its own preview to the landing, the armour's part and the
// landing's block counted), whoever steers; the deliberate ways down stay theirs (an announced drop, a ride, the fall
// reflex's steer back, water ends a fall unhurt). Not for a push (pushBrake keeps to the falls that kill).
// 19h3 (docs/phases/19h3.md), the owner's word (2026-12-04, on 19h2's open point 1): in the End with none of the means
// against the crystals (crystalBook.ts deathAllowed: the model is told a death is allowed as the way back), a way into the
// void is no harm (FallRule.voidAllowed, from voidDeath.ts through GuardOptions.voidAllowed), whoever steers and for a push
// too; lava and every fall onto ground that the rules above hold stay held. Nowhere else.
// 19f4 (docs/phases/19f4.md; 16w's note, 19f3's open point 9): the fall is counted as the game counts it in a climbable too:
// none there (the game resets the fall's distance every tick the feet's cell is #climbable), live
// (trackFall) and in the previews (followWay), behind vines.ts vineKnobs.guard. The owner's word 79 (a climb down a long
// column of vines): a climb down a column of 17 read as a fall of 17 at its foot, held back there as more than half the health.
// lip1 (docs/phases/lip1.md; Toby's death of 2026-12-11 in the owner's own world, the water of the portal's cast over a lava
// lake): a body in water one deep on a floor wades (wadesAt). The physics reads any water block at the body as water to swim in
// (the thin end of a run, a ninth of a block high, too), so the plugin's walk, which holds the jump in water, lifted the body off
// the floor: it floated under the cave's roof at 0.2 over the floor, carried by the run to the lava's lip and out over the lava,
// held there by this guard's own retreat (forward and the jump, "swimming") in the last hair of the water cell, 12 s and more
// ("no progress"), until a dig's look turned its keys and it went in. Sneak, a player's key at an edge, was never held in water
// (letGoKeys), and a way counted as safe "in water" as soon as it was slow there, the body sinking beside the floor's edge too.
// Now (lipKnobs): where lava or a deadly fall is in reach, a wading body's jump is not pressed (it walks on the floor, as a
// player in water under its knees does; pressed against a block it still is: the step up a bank); the keys let go hold sneak
// while it wades (the edge holds a sneaking box on the floor against the run's push); and a way ends "in water" only where the
// water holds the body: on the floor, or its middle's own column water.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { lavaEdgeKnobs, lavaTouchCell, serverTop, type LavaTopAt, type TouchOptions } from "./lavaFlow";
import { reactingOf } from "./reacting";
import { CLIMB_PLANTS, climbResetsFall } from "./vines";

// The copy of prismarine-physics mineflayer's physics loads, so that a prediction moves as the bot will (fallBreak.ts, nav.ts).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  PlayerState: new (bot: unknown, control: Keys) => SimState;
};

export type Keys = { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
export type Control = keyof Keys;
const CONTROLS: Control[] = ["forward", "back", "left", "right", "jump", "sprint", "sneak"];
const MOVES: Control[] = ["forward", "back", "left", "right", "jump", "sprint"];
const NONE: Keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

interface SimState {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  isInWater: boolean;
  isInLava: boolean;
  yaw: number;
  control: Keys;
  jumpQueued: boolean;
}
type SimWorld = { getBlock: (p: Vec3) => unknown };
type Simulator = { simulatePlayer: (s: SimState, w: SimWorld) => void };

/** How many ticks a way is followed at most (a fall of 60 takes about 80: stepEndsInLava's LAVA_FALL_TICKS). */
export const LOOK_TICKS = 100;
/** On the ground slower than this (blocks a tick) the body is at rest (the physics' own cut: below it the speed is set to 0). */
const AT_REST = 0.003;
/** In water slower than this across, three ticks on, the body is held by it (the way ends there); else WATER_TICKS on. */
const WATER_SLOW = 0.03;
const WATER_TICKS = 20;
/** A column is looked down this far for lava under an open floor (the deepest fall followed). */
const REACH_DEPTH = 80;
/** A push's velocity is the push's for this long at least, and until the body is on the ground again (or PUSH_MAX_MS). */
const PUSH_MS = 400;
/**
 * A velocity the server sends is a push from this speed across (blocks a tick; a blow's knock-back is 0.4, half the
 * speed before it kept). Under it a hurt's motion sync (fire, magma, a fall: the server sends its own idea of the motion
 * after every hurt), which no guard may stand aside for: out_of_fire's walk burns as it goes.
 */
export const PUSH_SPEED = 0.2;
const PUSH_MAX_MS = 3000;
/** escape_lava steers unguarded this long after the body was last in lava (a swim's surfacing, the step out). */
export const ESCAPE_GRACE_MS = 1000;
/** Vetoes this close together are one stop (blocking(); nav.ts runGoal ends a walk the guard stops for LAVA_STOP_MS). */
const STOP_GAP_MS = 600;

// --- the world by state ids (cheap: no Block made) -----------------------------------------------------------------

export type StateAt = (x: number, y: number, z: number) => number;
export interface Kinds {
  lavaMin: number;
  lavaMax: number;
  /** 1 for a state whose box is a full block's (what a column's fall stops on), by state id. */
  solid: Uint8Array;
  /** 1 for water and a bubble column (a fall ends in them unhurt), by state id. */
  water: Uint8Array;
  /** The end portal's state (a body in it is taken to the other dimension: its way ends there). */
  endPortal: number;
  /** 19f4: 1 for a climbable the body climbs (the ladder and the climb plants: vines.ts CLIMB_PLANTS), by state id: no fall counted in one. */
  climb?: Uint8Array;
}

/** 19f4: the climbables the body climbs, in which the game counts no fall (not scaffolding: prismarine does not climb it). */
const CLIMBS: ReadonlySet<string> = new Set(["ladder", ...CLIMB_PLANTS]);

/** 19f4: whether the cell (x, y, z) is a climbable in which the game counts no fall, with vineKnobs.guard on. */
function climbsAt(stateAt: StateAt, k: Kinds, x: number, y: number, z: number): boolean {
  return k.climb !== undefined && climbResetsFall() && k.climb[stateAt(Math.floor(x), Math.floor(y), Math.floor(z))] === 1;
}

const kindsByRegistry = new WeakMap<object, Kinds>();

/** The registry's lava states and full blocks, by state id (cached per registry). */
export function kindsOf(registry: Bot["registry"]): Kinds {
  const cached = kindsByRegistry.get(registry as object);
  if (cached) return cached;
  const blocks = (registry as unknown as { blocksArray: Array<{ name: string; minStateId?: number; maxStateId?: number; id: number; boundingBox: string }> }).blocksArray;
  let max = 0;
  for (const b of blocks) max = Math.max(max, b.maxStateId ?? b.id);
  const solid = new Uint8Array(max + 1);
  const water = new Uint8Array(max + 1);
  const climb = new Uint8Array(max + 1);
  let lavaMin = -1;
  let lavaMax = -2;
  let endPortal = -1;
  for (const b of blocks) {
    const lo = b.minStateId ?? b.id;
    const hi = b.maxStateId ?? b.id;
    if (b.name === "lava") {
      lavaMin = lo;
      lavaMax = hi;
    }
    if (b.name === "end_portal") endPortal = lo;
    if (b.boundingBox === "block") for (let s = lo; s <= hi; s++) solid[s] = 1;
    if (b.name === "water" || b.name === "bubble_column") for (let s = lo; s <= hi; s++) water[s] = 1;
    if (CLIMBS.has(b.name)) for (let s = lo; s <= hi; s++) climb[s] = 1;
  }
  const kinds = { lavaMin, lavaMax, solid, water, endPortal, climb };
  kindsByRegistry.set(registry as object, kinds);
  return kinds;
}

/** A state lookup on the bot's world (0, air, where no chunk is loaded). */
export function stateLookup(bot: Bot): StateAt {
  const world = bot.world as unknown as { getBlockStateId(p: { x: number; y: number; z: number }): number | null | undefined };
  const p = { x: 0, y: 0, z: 0 };
  return (x, y, z) => {
    p.x = x;
    p.y = y;
    p.z = z;
    return world.getBlockStateId(p) ?? 0;
  };
}

const isLavaState = (k: Kinds, id: number): boolean => id >= k.lavaMin && id <= k.lavaMax;

/**
 * lip1 (docs/phases/lip1.md): the round's switches, each on by default; a test measures the line (off) against the fix (on).
 * - wade: where lava or a deadly fall is within reach (the gate), the jump of a wading body is not pressed, but when it is
 *   pressed against a block (the step up out of the water);
 * - sneak: the keys let go hold sneak while the body wades (before: never in water), in the previews and for the body, and the
 *   retreat presses no jump there;
 * - held: a previewed way ends "in water" only where the water holds the body (on the floor, or its middle's column water at
 *   its height), not while it sinks beside a floor's edge with a hair of its box in the water cell.
 */
export const lipKnobs = { wade: true, sneak: true, held: true };

/**
 * lip1: whether a body at `pos` wades: in the lowest cells the physics reads its water from (floor(y + 0.401), as
 * prismarine-physics' water box), a column of its box holds water, and every such column has a floor under that water and no
 * water over it (one deep: the thin end of a run, a sheet over a floor, a pool to the knees). Not a body afloat in water two
 * deep, nor one over water with no floor under it.
 */
export function wadesAt(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }): boolean {
  const y = Math.floor(pos.y + 0.401);
  let wet = false;
  for (let x = Math.floor(pos.x - 0.299); x <= Math.floor(pos.x + 0.299); x++) {
    for (let z = Math.floor(pos.z - 0.299); z <= Math.floor(pos.z + 0.299); z++) {
      if (k.water[stateAt(x, y, z)] !== 1) continue;
      if (k.water[stateAt(x, y + 1, z)] === 1 || k.solid[stateAt(x, y - 1, z)] !== 1) return false;
      wet = true;
    }
  }
  return wet;
}

/** lip1: whether the water holds a body the physics has in water at `pos`: its middle's own column is water at its height. */
function waterHolds(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }): boolean {
  const x = Math.floor(pos.x);
  const z = Math.floor(pos.z);
  return k.water[stateAt(x, Math.floor(pos.y + 0.401), z)] === 1 || k.water[stateAt(x, Math.floor(pos.y + 1.399), z)] === 1;
}

/** The y of the lava's top in the cell (the cell's own top with lava over it), or null: lavaFlow.lavaTop by state ids. */
export function lavaTopAt(stateAt: StateAt, k: Kinds, x: number, y: number, z: number): number | null {
  const id = stateAt(x, y, z);
  if (!isLavaState(k, id)) return null;
  if (isLavaState(k, stateAt(x, y + 1, z))) return y + 1;
  const level = id - k.lavaMin;
  const amount = level === 0 || level >= 8 ? 8 : 8 - level;
  return y + amount / 9;
}

/** lavaedge1: the lava tops by state ids as the server reckons them (lavaFlow.serverTop); lavaEdgeKnobs.server off, lavaTopAt's. */
export function serverTopsAt(stateAt: StateAt, k: Kinds): LavaTopAt {
  if (!lavaEdgeKnobs.server) return (x, y, z) => lavaTopAt(stateAt, k, x, y, z);
  return (x, y, z) => {
    const id = stateAt(x, y, z);
    if (!isLavaState(k, id)) return null;
    const level = id - k.lavaMin;
    return serverTop(y, level === 0 || level >= 8 ? 8 : 8 - level, isLavaState(k, stateAt(x, y + 1, z)));
  };
}

/**
 * The server's test of a box in lava (lavaFlow.boxInLava and lavaTouchCell, by state ids): lavaedge1, the box at `pos`
 * (0.6 wide, 1.8 high) in a lava cell by more than 1.0E-5 to a side and under its top by more than 1.0E-7, on the path from
 * `options.from` when given (the server's movement of a tick), widened by `options.grow`; before, shrunk by 0.001 with a lava
 * top at or over its bottom. The cell, or null.
 */
export function lavaTouchAt(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }, options: TouchOptions = {}): Vec3 | null {
  return lavaTouchCell(serverTopsAt(stateAt, k), pos, options);
}

/**
 * lavaedge1 (tobycm1 run 40: the let-go's rest 0.0004 inside a lavafall's cell, burned standing): the hair the guard's
 * previews keep the box off lava, beyond the server's rule, while the body is that far off it now (closer, the previews take
 * the server's rule alone, so that a way out of the hair is still told from one deeper in). lavaGuardEdge.hair off: none.
 */
export const LAVA_HAIR = 0.01;
export const lavaGuardEdge = { hair: true };

/** lavaedge1: the hair for the previews from a body at `pos`: LAVA_HAIR while its box that much wider touches no lava, else 0. */
export function wayHair(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }): number {
  if (!lavaEdgeKnobs.server || !lavaGuardEdge.hair) return 0;
  return lavaTouchAt(stateAt, k, pos, { grow: LAVA_HAIR }) ? 0 : LAVA_HAIR;
}

/** Whether the box at `pos` reaches into an end portal block (its shape 0.75 high): the body is taken away from there. */
export function inEndPortal(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }): boolean {
  if (k.endPortal < 0) return false;
  const e = 0.001;
  for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + 1.8 - e); y++) {
    if (pos.y + e > y + 0.75) continue;
    for (let x = Math.floor(pos.x - 0.3 + e); x <= Math.floor(pos.x + 0.3 - e); x++) {
      for (let z = Math.floor(pos.z - 0.3 + e); z <= Math.floor(pos.z + 0.3 - e); z++) if (stateAt(x, y, z) === k.endPortal) return true;
    }
  }
  return false;
}

/**
 * 11j, the owner's word widened (2026-11-26): a fall that would kill is a way the guard does not let the body make
 * either (onto ground, into the void), but for a drop the body planned and announced (drops.ts takeDrop: the fall reflex
 * told, a full bucket, not the Nether, 5 to 60 blocks, a landing it catches). `health` the bot's; `reduction` what its armour
 * takes off a fall (Feather Falling and Protection, as vanilla's enchantment protection: 3 and 1 a level, 20 at most, 4% a
 * point); `minY` the world's floor (under it the void); `fallen` the fall the body is in already (as the game counts it).
 */
export interface FallRule {
  health: number;
  reduction: number;
  minY: number;
  fallen: number;
  /**
   * 12r (z11j-s4): a landing after a fall of this many blocks or more onto ground harms too, though it does not kill (a
   * flight's: FLIGHT_WORST_FALL); absent, only one that kills.
   */
  worstFall?: number;
  /**
   * 14a (z13k-s2): a landing whose harm is more than half of this (the full health, FULL_HEALTH) is held back too, though it
   * does not kill; absent, as before.
   */
  halfOf?: number;
  /**
   * 19h3: a way into the void (under `minY`) is no harm: in the End while a death is allowed there (voidDeath.ts voidAllowed:
   * a pillar open, none of the means against the crystals). Absent, the void is held back as before.
   */
  voidAllowed?: boolean;
}

/** The game's safe fall: the damage is the distance beyond it, rounded up (fallBreak.ts SAFE_FALL). */
const SAFE_FALL = 3;

/** What a landing on `name` does to a fall's damage (the game's landing rule; fallBreak.ts landingFactor). */
function landingFactorOf(name: string): number {
  if (name === "hay_block" || name === "honey_block") return 0.2;
  if (name === "slime_block") return 0;
  if (name.endsWith("_bed")) return 0.5;
  return 1;
}

/** A fall's damage to the body by the rule (fallBreak.ts fallDamage, less the armour's part). */
export function fallHarm(rule: FallRule, distance: number, landing: string): number {
  const d = (distance - SAFE_FALL) * landingFactorOf(landing);
  const base = d <= 0 ? 0 : Math.ceil(d - 1e-6);
  return base * (1 - rule.reduction);
}

/** Whether a fall of `distance` onto `landing` kills the body (its damage at or over the health). */
export function fallKills(rule: FallRule, distance: number, landing: string): boolean {
  return fallHarm(rule, distance, landing) >= rule.health;
}

/** The fall that kills at the rule's health with no landing's softening (the gate's depth: a deeper column is looked at with the physics). */
export function lethalFall(rule: FallRule): number {
  return SAFE_FALL + Math.floor(rule.health / Math.max(0.2, 1 - rule.reduction)) - rule.fallen;
}

/**
 * 12r, z11j-s4's death (263 min, a cave at y 50): a flight from a creeper slid off a one-wide ledge's corner 13 down onto
 * stone, 17.5 to 10, among zombies; at that health no fall of 13 kills, so the guard let it be. In a flight (FLIGHT_STEERING)
 * a way that ends in a fall of more than this many blocks onto ground (4 health or more, two hearts) is held back as one
 * that kills is: a player running from a danger does not run off a drop that takes that much. Planned drops are 4 at most
 * (the walk's maxDropDown), a drop into water ends unhurt, an announced drop is the body's.
 */
export const FLIGHT_WORST_FALL = 7;
/**
 * 17e (z17d-s5, docs/phases/17e.md), the owner's word (2026-12-02): "He should not be allowed to go 4 blocks in pathfinding,
 * unless he places a block under himself while falling" (the clutch drop, clutchDrop.ts 10j), and "momentum should never
 * carry the bot on and down slopes; when he wants to stop, he should stop". In a flight on foot from mobs (HURTING_FLIGHTS)
 * a way that ends in a fall of this many blocks or more onto
 * ground (one damage or more: a fall of n hurts n - 3) is held back as 12r's worst is, whoever steers in it, but for a step
 * off the body announced itself (nav.ts expectStepOff: the clutch drop's take-off with a block to place, drops.ts's, a
 * portal's). Not the creeper's run (creeper_blast: a drop of 4 to 6 is less than its blast) nor the swim from drowned: 12r's
 * worst as before. The plugin's own drops fall 3 at most (its floor maxDropDown under the feet's cell), so only a way the keys'
 * momentum takes over a rim is held. z17d-s5's flight at health 3 came down from the plugin's jump, let go in the air, onto a
 * stone's rim at sprint speed, its box carried 0.06 past the rim in that same tick ("on the ground" by the tick's vertical
 * collision at its old place, before the sideways move, as vanilla's order is too), and the guard's let-go a tick later held
 * nothing: it had let each tick before go, the let-go after it a fall of 4 at 1 damage, under every rule here; 4 down onto
 * the zombie, dead. With the rule the stop is made while the box is still on the stone. lavaGuardKnobs.flightHurting off:
 * FLIGHT_WORST_FALL as before (the line).
 */
export const FLIGHT_HURTING_FALL = 4;
/** 17e's switch (the server test measures the line, off, against the fix, on). */
export const lavaGuardKnobs = { flightHurting: true };
/** 17e: the flights a fall that hurts is held back in (the low-health flight and the group's, z17d-s5's was the first). */
export const HURTING_FLIGHTS: ReadonlySet<string> = new Set(["flee", "flee_group"]);
/** 17e: the worst fall of the flight `reacting` (one of FLIGHT_STEERING): FLIGHT_HURTING_FALL with the knob on in HURTING_FLIGHTS and no step off announced, else 12r's. */
export function flightWorstFall(reacting: string, stepOff = false): number {
  return lavaGuardKnobs.flightHurting && HURTING_FLIGHTS.has(reacting) && !stepOff ? FLIGHT_HURTING_FALL : FLIGHT_WORST_FALL;
}
/** 12r: the reactions that run from a danger (reflexes.ts RUNNING, and creeper_blast: its run and its flight after). */
export const FLIGHT_STEERING: ReadonlySet<string> = new Set(["flee", "flee_group", "flee_drowned", "creeper_blast"]);

/** 14a: the full health a fall may cost no more than half of (vanilla's max_health of a player; nothing here raises it). */
export const FULL_HEALTH = 20;

/** 14a: why the rule holds a fall of `distance` onto `landing` back: it kills, (12r) a flight's worst or deeper, (14a) more than half the full health; or null. */
export function fallOver(rule: FallRule, distance: number, landing: string): "kills" | "flight" | "half" | null {
  if (fallKills(rule, distance, landing)) return "kills";
  const harm = fallHarm(rule, distance, landing);
  if (harm <= 0) return null;
  if (rule.worstFall !== undefined && harm >= fallHarm(rule, rule.worstFall, "stone")) return "flight";
  if (rule.halfOf !== undefined && harm > rule.halfOf / 2) return "half";
  return null;
}

/** Whether a fall of `distance` onto `landing` harms the body by the rule: it kills, (12r) it is the rule's worst fall or worse, (14a) it costs more than half the full health. */
export function fallHarms(rule: FallRule, distance: number, landing: string): boolean {
  return fallOver(rule, distance, landing) !== null;
}

/**
 * The shallowest fall the rule holds back with no landing's softening (the gate's depth): the one that kills, (12r) its
 * worst, (14a) the one past half the full health (a fall of more than 3 + 10 at no reduction: 11 and more then).
 */
export function harmingFall(rule: FallRule): number {
  let depth = lethalFall(rule);
  if (rule.worstFall !== undefined) depth = Math.min(depth, rule.worstFall - rule.fallen);
  if (rule.halfOf !== undefined) depth = Math.min(depth, SAFE_FALL + Math.floor(rule.halfOf / 2 / Math.max(0.2, 1 - rule.reduction)) - rule.fallen);
  return depth;
}

/** What the armour worn takes off a fall: vanilla's enchantment protection (Feather Falling 3 a level, Protection 1), 20 at most, 4% a point. */
export function armourFallReduction(bot: Bot): number {
  let epf = 0;
  const slots = (bot.inventory as unknown as { slots?: Array<{ enchants?: Array<{ name: string; lvl: number }> } | null> } | undefined)?.slots ?? [];
  for (const i of [5, 6, 7, 8]) {
    let enchants: Array<{ name: string; lvl: number }> = [];
    try {
      enchants = slots[i]?.enchants ?? [];
    } catch {
      enchants = [];
    }
    for (const e of enchants) {
      if (e.name === "feather_falling") epf += 3 * e.lvl;
      else if (e.name === "protection") epf += e.lvl;
    }
  }
  return Math.min(20, epf) * 0.04;
}

/**
 * Whether lava, or a fall the rule finds deadly (null: none looked for), lies within the reach of a body at `pos` over the
 * next ticks: in a column within `reach` across, from 3 over the feet (a jump's head) down to the first full block under the
 * feet's level (the floor a fall stops on; water ends a fall), REACH_DEPTH at most: lava in it, the world's floor passed
 * (the void), no floor within the deadly depth (lethalFall) or within REACH_DEPTH. The cheap look before the physics is
 * asked (the gate).
 */
export function dangerWithinReach(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }, reach: number, fall: FallRule | null = null): boolean {
  const feet = Math.floor(pos.y + 1e-3);
  // A jump's height on top of the drop under the feet.
  const deadly = fall ? Math.max(1, harmingFall(fall) - 2) : Infinity;
  for (let x = Math.floor(pos.x - reach); x <= Math.floor(pos.x + reach); x++) {
    for (let z = Math.floor(pos.z - reach); z <= Math.floor(pos.z + reach); z++) {
      let floored = false;
      for (let y = feet + 3; y >= feet - REACH_DEPTH; y--) {
        if (fall && y < fall.minY) return true;
        const id = stateAt(x, y, z);
        if (isLavaState(k, id)) return true;
        if (y < feet && (k.solid[id] === 1 || k.water[id] === 1)) {
          if (feet - 1 - y >= deadly) return true;
          floored = true;
          break;
        }
      }
      if (!floored && fall) return true;
    }
  }
  return false;
}

/** The lava-only gate (no fall looked for). */
export function lavaWithinReach(stateAt: StateAt, k: Kinds, pos: { x: number; y: number; z: number }, reach: number): boolean {
  return dangerWithinReach(stateAt, k, pos, reach, null);
}

/** How far across (blocks) a body can get before it is at rest: its box, a tick's keys, and its speed's coast (11 times a tick's in the air). */
export function reachOf(speed: number, keys: boolean): number {
  return Math.min(8, 0.35 + 11.2 * speed + (keys ? 1.3 : 0.1));
}

// --- following a way with the body's physics ---------------------------------------------------------------------------

/** What ends a way badly: lava touched, a fall that kills (onto ground), the void. */
export type Harm = "lava" | "fall" | "void";

export interface Way {
  /** The first tick (1 = the next) the way harms the body (lava touched, a deadly landing, the void), the cell, where the body is then, the fall; null: none. */
  touch: { tick: number; cell: Vec3; at: Vec3; harm: Harm; fall?: number; /** 12r: a fall that harms by the rule's worst, not one that kills. */ hurts?: boolean; /** 14a: which rule, with `hurts`: a flight's worst, or more than half the full health. */ over?: "flight" | "half"; /** 17e: the flight's worst fall the rule held (with `over` "flight"). */ worst?: number } | null;
  /** How the way ended: at rest on the ground, in water, through the end portal, still in the air at the end of the look, harmed. */
  end: "rest" | "water" | "portal" | "air" | "lava" | "fall" | "void";
  ticks: number;
  /** Where the body is after the first tick (the keys' tick), for the push's watch. */
  next: { pos: Vec3; vel: Vec3 };
}

/**
 * The keys a way lets go to: none, sneak held out of water (vanilla's sneak keeps a body on the ground at an edge). `inWater`:
 * afloat in it; lip1: a body that wades (wadesAt) is on a floor and holds sneak as on land (afloatAt).
 */
export function letGoKeys(inWater: boolean): Keys {
  return { ...NONE, sneak: !inWater };
}

/** lip1: in water and not wading (lipKnobs.sneak off: in water at all, as before). */
function afloatAt(stateAt: StateAt, k: Kinds, inWater: boolean, pos: { x: number; y: number; z: number }): boolean {
  return inWater && !(lipKnobs.sneak && wadesAt(stateAt, k, pos));
}

/**
 * The keys that slow a body moving at `vel` against its way, the look as it is (`yaw`, mineflayer's: forward is
 * (-sin, -cos)): back while it moves the way it faces, forward while it moves backwards, the side key against a sideways
 * speed; none under `min`.
 */
export function brakeKeys(vel: { x: number; z: number }, yaw: number, min = 0.02): Keys {
  const f = -vel.x * Math.sin(yaw) - vel.z * Math.cos(yaw);
  const r = vel.x * Math.cos(yaw) - vel.z * Math.sin(yaw);
  return { ...NONE, back: f > min, forward: f < -min, left: r > min, right: r < -min };
}

export type Plan = "keys" | "letGo" | "brake";

/** A step's keys held this many ticks (and through a fall or a flight it begins in them, to its landing) for the follow-through. */
export const FOLLOW_TICKS = 8;
/** The longest a follow-through holds its keys in a fall (a fall of 20 takes about 35 ticks). */
const FOLLOW_AIR_TICKS = 40;

export interface WayOptions {
  /** The keys held on through a fall or a flight begun while they are held, let go at its landing (FOLLOW_AIR_TICKS at most). */
  throughLanding?: boolean;
  /** The look the keys are held at (a commitment's), else the bot's. */
  yaw?: number;
  /**
   * The tick (1 the next) the jump key goes down with the keys (a run-up's take-off); before it and after it the keys
   * without the jump. Without it the jump key is as `keys` has it in the first tick only (a take-off; not again on landing).
   */
  jumpAt?: number;
  /** Falls weighed too (a landing that kills, the void), by this rule; null or absent: lava only. */
  fall?: FallRule | null;
  /** The keys held only until the body's middle is this near the point across (a retreat to its last safe cell), then let go. */
  until?: { x: number; z: number; r: number };
  /** lavaedge1: the hair the box is widened by for lava (wayHair); absent, the server's rule alone. */
  grow?: number;
}

/**
 * Follows the body from `bot`'s state: the first `keyTicks` ticks with `keys` (a queued jump as `jumpQueued`; the jump
 * key in the first tick only, or at `jumpAt`), then the plan's keys until at rest: "letGo" every key let go with sneak
 * (letGoKeys), "brake" the keys against the way while the speed has a part they oppose, then let go. Every tick the box
 * is looked at for lava (lavaTouchAt; lavaedge1: on its path from the tick before, as the server looks, widened by
 * `options.grow`). With `throughLanding` the keys are held on while the body is in a fall or a flight
 * begun under them, and let go at its landing.
 */
export function followWay(bot: Bot, sim: Simulator, world: SimWorld, stateAt: StateAt, k: Kinds, keys: Keys, jumpQueued: boolean, keyTicks: number, then: Plan, maxTicks = LOOK_TICKS, options: WayOptions = {}): Way {
  const state = new physicsModule.PlayerState(bot, { ...keys, jump: options.jumpAt === undefined ? keys.jump : options.jumpAt === 1 });
  state.jumpQueued = jumpQueued;
  if (options.yaw !== undefined) state.yaw = options.yaw;
  let brake: Keys | null = then === "brake" ? brakeKeys(state.vel, state.yaw) : null;
  let next: Way["next"] | null = null;
  let still = 0;
  let keyEnd = keyTicks;
  let flew = !state.onGround;
  let wet = 0;
  const fall = options.fall ?? null;
  let fallen = fall ? fall.fallen : 0;
  let lastY = state.pos.y;
  let prev = state.pos.clone();
  for (let i = 1; i <= maxTicks; i++) {
    if (options.until && i > 1 && i <= keyEnd && Math.hypot(state.pos.x - options.until.x, state.pos.z - options.until.z) <= options.until.r) keyEnd = i - 1;
    if (options.throughLanding && i > 1 && i <= keyEnd + 1) {
      // The fall or flight begun under the keys: held to its landing; landed after one: let go from here.
      if (!state.onGround) {
        flew = true;
        if (i > keyEnd && i <= keyTicks + FOLLOW_AIR_TICKS) keyEnd = i;
      } else if (flew && i <= keyEnd && (options.jumpAt === undefined || i > options.jumpAt)) keyEnd = i - 1;
    }
    if (i > keyEnd) {
      if (brake) {
        brake = brakeKeys(state.vel, state.yaw);
        if (!brake.forward && !brake.back && !brake.left && !brake.right) brake = null;
      }
      state.control = brake ?? letGoKeys(afloatAt(stateAt, k, state.isInWater, state.pos));
      if (i === keyEnd + 1) state.jumpQueued = false;
    } else if (i > 1) state.control = { ...keys, jump: i === options.jumpAt };
    sim.simulatePlayer(state, world);
    if (!next) next = { pos: state.pos.clone(), vel: state.vel.clone() };
    const from = prev;
    prev = state.pos.clone();
    // In the end portal the server takes the body away that tick: the way ends there.
    if (inEndPortal(stateAt, k, state.pos)) return { touch: null, end: "portal", ticks: i, next };
    const cell = lavaTouchAt(stateAt, k, state.pos, { from, grow: options.grow ?? 0 });
    if (cell) return { touch: { tick: i, cell, at: state.pos.clone(), harm: "lava" }, end: "lava", ticks: i, next };
    if (fall) {
      // The fall as the game counts it: what the body went down since it last stood; ended by water, judged at the landing.
      if (state.pos.y < lastY) fallen += lastY - state.pos.y;
      lastY = state.pos.y;
      // 19f4: none in a climbable (the game resets it there every tick).
      if (climbsAt(stateAt, k, state.pos.x, state.pos.y, state.pos.z)) fallen = 0;
      // 19h3: the void let through where a death is allowed (the End, none of the means): the way ends there, unharmed.
      if (state.pos.y < fall.minY) return fall.voidAllowed ? { touch: null, end: "void", ticks: i, next } : { touch: { tick: i, cell: state.pos.floored(), at: state.pos.clone(), harm: "void", fall: fallen }, end: "void", ticks: i, next };
      if (state.isInWater) fallen = 0;
      else if (state.onGround) {
        if (fallen > SAFE_FALL) {
          const under = world.getBlock(new Vec3(state.pos.x, state.pos.y - 0.01, state.pos.z)) as { name?: string } | null;
          const over = fallOver(fall, fallen, under?.name ?? "stone");
          if (over) return { touch: { tick: i, cell: state.pos.floored(), at: state.pos.clone(), harm: "fall", fall: fallen, ...(over === "kills" ? {} : { hurts: true, over, ...(over === "flight" ? { worst: fall.worstFall } : {}) }) }, end: "fall", ticks: i, next };
        }
        fallen = 0;
      }
    }
    if (i <= keyEnd) continue;
    if (state.isInWater) {
      // 11i's open cases: water ends a way only once the body is held in it (slow across, or WATER_TICKS on): a body
      // swimming out of a free waterfall's column is followed out of it, into the fall beside.
      // lip1: and only where the water holds it (on the floor, or its middle's column water): a body past a floor's edge with
      // a hair of its box still in the water cell sinks on, into what lies under it (Toby's lip: the lava).
      if (lipKnobs.held && !state.onGround && !waterHolds(stateAt, k, state.pos)) {
        wet = 0;
        still = 0;
        continue;
      }
      if (++wet >= WATER_TICKS || (wet >= 3 && Math.hypot(state.vel.x, state.vel.z) < WATER_SLOW)) return { touch: null, end: "water", ticks: i, next };
      still = 0;
      continue;
    }
    wet = 0;
    if (state.onGround && Math.hypot(state.vel.x, state.vel.z) < AT_REST) {
      if (++still >= 2) return { touch: null, end: "rest", ticks: i, next };
    } else still = 0;
  }
  return { touch: null, end: "air", ticks: maxTicks, next: next ?? { pos: state.pos.clone(), vel: state.vel.clone() } };
}

/** A world for the physics whose blocks are read once each for one decision (bot.blockAt makes a Block every call). */
export function memoWorld(bot: Bot): SimWorld {
  const seen = new Map<string, unknown>();
  return {
    getBlock: (p: Vec3) => {
      const key = `${p.x},${p.y},${p.z}`;
      if (seen.has(key)) return seen.get(key);
      const b = bot.blockAt(p, false);
      seen.set(key, b);
      return b;
    }
  };
}

// --- the guard -----------------------------------------------------------------------------------------------------------

/**
 * A move the guard let through for what comes after its tick (the follow-through, or the run-up to a planned jump): its
 * keys (no jump) and look, the ticks they are held for (and through a fall or flight begun in them), the jump a run-up
 * takes off with (in `jumpIn` ticks; null for none). Held by the guard if the steering turns from it or lets go.
 */
export interface Commitment {
  keys: Keys;
  yaw: number;
  ticks: number;
  jumpIn: number | null;
}

/** The longest a retreat to the last safe cell holds its keys (it lets go within 0.25 of the cell's middle). */
const RETREAT_TICKS = 12;

/** The ticks of a run-up looked at for the take-off of the jump the plugin plans (it presses the jump at the rim). */
export const RUN_UP_TICKS = 8;

/** The way a commitment makes from now: its keys for its ticks (the run-up's jump at its tick), held to a landing, then let go. */
function commitmentWay(c: Commitment): { keys: Keys; keyTicks: number; options: WayOptions } {
  const keys = { ...c.keys, jump: false };
  if (c.jumpIn !== null) return { keys, keyTicks: Math.max(c.ticks, c.jumpIn + 1), options: { yaw: c.yaw, jumpAt: c.jumpIn + 1, throughLanding: c.ticks > c.jumpIn + 1 } };
  return { keys, keyTicks: c.ticks, options: { yaw: c.yaw, throughLanding: true } };
}

/** The follow-through and the commitment (LAVA_GUARD_FOLLOW=off: only the tick and the let-go, for measuring). */
export const followOn = (): boolean => (process.env.LAVA_GUARD_FOLLOW ?? "on").trim().toLowerCase() !== "off";

/** The jump the steering's plan makes next (10c): a simple one (a gap of one), a long one, or none. */
export type PlannedJumpKind = "simple" | "long" | null;

export interface Decision {
  /** The keys the physics gets. */
  keys: Keys;
  /** Whether the intended keys go through. */
  passed: boolean;
  plan: Plan | "follow" | "runUp" | "commit" | "retreat" | "none";
  /** With "follow" and "runUp", the move now committed to; with "commit", the one held (its look). */
  commit?: Commitment;
  /** The touch the intended keys would have made (when not passed), or the one nothing keeps off. */
  touch: Way["touch"];
  /** Whether the way the body is given touches lava all the same (nothing keeps it off). */
  doomed: boolean;
  /** Physics ticks followed for it (the cost). */
  simulated: number;
}

/**
 * The decision for the next tick (pure but for the physics):
 * 1. the intended keys when their tick and the let-go after it stay off lava (a jump's take-off: its flight with every key
 *    let go after it, the owner's rule for jumps);
 * 2. the follow-through: the intended keys held on (FOLLOW_TICKS, and through a fall they begin to its landing) when that
 *    stays off lava: a step down a ledge beside lava lands where it was planned, not where a let-go at the rim drops it. A
 *    take-off only for the plugin's planned simple jump (10c, the owner's word: simple jumps always; over lava they land
 *    with the air's keys held): its flight held to the landing. 12k: and for its planned long jump (`planned` "long": nav.ts
 *    gives it only where the jumps' rules let it be taken, not under fire, not in a fight's moves) whose let-go falls rather
 *    than into lava: its flight held to the landing too, let through when it comes down (11t's course drill: the long jump off a
 *    pillar over a ravine's slot was held at its take-off, every key let go, and the walk ended "unreachable"). The move is
 *    committed to;
 * 3. the run-up to the plugin's planned jump (it presses the jump at the rim): the keys held, the jump at a later tick, its
 *    flight held to the landing for a simple jump and a long one as in 2, else let go after the take-off; committed to;
 * 4. the move committed to before, held on with its look, when it still stays off lava: a plan replaced or let go in the
 *    move's fall or flight (11e's flip, 9v's and 7b's let-go in the air) does not turn the body into lava;
 * 5. let go with sneak; 6. brake; 7. else nothing keeps it off: the intended keys go (said once; a doomed way, not a stop).
 * `jumpQueued` the bot's queue (with the intended jump pressed now it is queued too).
 */
export function decide(bot: Bot, sim: Simulator, stateAt: StateAt, k: Kinds, intended: Keys, jumpQueued: boolean, commit: Commitment | null = null, planned: PlannedJumpKind = null, fall: FallRule | null = null, anchor: { x: number; z: number } | null = null): Decision {
  // lavaedge1: the hair only where it leaves a way: a body more than the hair off the lava whose every way to rest (the let-go,
  // the brake, the retreat) ends within the hair would get none at all and the steering's keys on into the lava; there the
  // decision is the server's rule alone (the deltaLava11e drill's walk-b and walk-c: a slow drift at a rim).
  const grow = wayHair(stateAt, k, bot.entity.position);
  const d = decideWith(bot, sim, stateAt, k, intended, jumpQueued, commit, planned, fall, anchor, grow);
  if (grow === 0 || d.plan !== "none") return d;
  const bare = decideWith(bot, sim, stateAt, k, intended, jumpQueued, commit, planned, fall, anchor, 0);
  return { ...bare, simulated: d.simulated + bare.simulated };
}

function decideWith(bot: Bot, sim: Simulator, stateAt: StateAt, k: Kinds, intended: Keys, jumpQueued: boolean, commit: Commitment | null, planned: PlannedJumpKind, fall: FallRule | null, anchor: { x: number; z: number } | null, grow: number): Decision {
  const world = memoWorld(bot);
  let simulated = 0;
  const run = (keys: Keys, queued: boolean, keyTicks: number, then: Plan, options: WayOptions = {}): Way => {
    const w = followWay(bot, sim, world, stateAt, k, keys, queued, keyTicks, then, LOOK_TICKS, { ...options, fall, grow });
    simulated += w.ticks;
    return w;
  };
  const own = run(intended, jumpQueued, 1, "letGo");
  if (!own.touch) return { keys: intended, passed: true, plan: "keys", touch: null, doomed: false, simulated };
  const moving = intended.forward || intended.back || intended.left || intended.right;
  const takeOff = bot.entity.onGround && (intended.jump || jumpQueued);
  const yaw = bot.entity.yaw;
  // 12k: the plugin's planned long jump is held through its flight to its landing as the simple one is (the owner's jump
  // rule, 10c: a jump it surely lands is always allowed; nav.ts plans none for the guard where the jumps' rules forbid it:
  // under fire, in a fight's moves), but only where its let-go falls rather than into lava (10c: no long jump over a column
  // down to lava, the planner's rule) and only when the way held comes down (not still in the air at the look's end).
  const long = planned === "long" && own.touch.harm !== "lava";
  const flightHeld = planned === "simple" || long;
  const landed = (w: Way): boolean => !w.touch && (!long || w.end !== "air");
  if (followOn() && moving && (!takeOff || flightHeld)) {
    const through = run(intended, jumpQueued, FOLLOW_TICKS, "letGo", { throughLanding: true });
    if (landed(through)) return { keys: intended, passed: true, plan: "follow", touch: null, doomed: false, simulated, commit: { keys: { ...intended, jump: false }, yaw, ticks: FOLLOW_TICKS - 1, jumpIn: null } };
  }
  if (followOn() && planned && intended.forward && !intended.jump && bot.entity.onGround) {
    for (let j = 2; j <= RUN_UP_TICKS + 1; j++) {
      const up = run({ ...intended, jump: false }, jumpQueued, flightHeld ? j + FOLLOW_TICKS : j, "letGo", { jumpAt: j, throughLanding: flightHeld });
      if (landed(up)) return { keys: intended, passed: true, plan: "runUp", touch: null, doomed: false, simulated, commit: { keys: { ...intended, jump: false }, yaw, ticks: flightHeld ? j - 1 + FOLLOW_TICKS : j - 1, jumpIn: j - 2 } };
    }
  }
  if (followOn() && commit && (commit.ticks > 0 || commit.jumpIn !== null)) {
    const way = commitmentWay(commit);
    const held = run(way.keys, false, way.keyTicks, "letGo", way.options);
    if (!held.touch) return { keys: { ...commit.keys, jump: commit.jumpIn === 0 }, passed: false, plan: "commit", touch: own.touch, doomed: false, simulated, commit };
  }
  // lip1: afloat (a wading body is on a floor: sneak in its let-go, no jump in its retreat).
  const inWater = afloatAt(stateAt, k, (bot.entity as unknown as { isInWater?: boolean }).isInWater === true, bot.entity.position);
  const letGo = letGoKeys(inWater);
  const go = run(letGo, false, 0, "letGo");
  if (!go.touch) return { keys: letGo, passed: false, plan: "letGo", touch: own.touch, doomed: false, simulated };
  const brake = brakeKeys(bot.entity.velocity, bot.entity.yaw);
  const braking = brake.forward || brake.back || brake.left || brake.right;
  const br = braking ? run(brake, false, 1, "brake") : null;
  if (br && !br.touch) return { keys: brake, passed: false, plan: "brake", touch: own.touch, doomed: false, simulated };
  // The retreat: forward (swimming: and up) toward the middle of the last cell the body stood on or swam in whole, the look
  // turned there, let go within 0.25 of it (11i's open case: at a free waterfall's corner the let-go slips out of the water).
  const p = bot.entity.position;
  if (anchor && Math.hypot(anchor.x - p.x, anchor.z - p.z) > 0.1 && Math.hypot(anchor.x - p.x, anchor.z - p.z) < 2) {
    const yaw = Math.atan2(-(anchor.x - p.x), -(anchor.z - p.z));
    const back: Keys = { ...NONE, forward: true, jump: inWater };
    const way = run(back, false, RETREAT_TICKS, "letGo", { yaw, until: { x: anchor.x, z: anchor.z, r: 0.25 } });
    if (!way.touch) return { keys: back, passed: false, plan: "retreat", touch: own.touch, doomed: false, simulated, commit: { keys: back, yaw, ticks: 0, jumpIn: null } };
  }
  // Nothing keeps it off (a push, a teleport into the air, a fall under way, a block gone): the keys as the steering has
  // them. Keys that change nothing are no help, and the steering may know more (the fall reflex's water, a pearl).
  return { keys: intended, passed: true, plan: "none", touch: own.touch, doomed: true, simulated };
}

/**
 * 12i (z11g-s8, 117.6 min): the keys against a push under way, when the push with the steering's keys as they are carries the
 * body into lava or a fall that kills (followed to rest, as decide follows a way) and the keys against its way keep it off:
 * brakeKeys of the body's speed now, recomputed every tick while the speed has a part they oppose, then let go with sneak
 * (followWay's "brake"); or null. Sneak is not held with them: the game scales a sneaking body's keys to 0.3 in the air as on
 * the ground, and its edge clamp holds only a body on the ground. A player's means (the keys, the look as it is): the air's
 * 0.02 a tick against a blow's knock-back. z11g-s8: an enderman's blow lifted the bot 0.6 and carried it 0.8 north off a
 * ledge one block deep, no key pressed but the fight's sneak; the box's last hair on the rim, then down 20 into the lava sea.
 * Only for a push the steering does not steer in (no move key): a reaction's walk or an escape keeps its own keys. Pure but
 * for the physics.
 */
export function pushBrake(bot: Bot, sim: Simulator, stateAt: StateAt, k: Kinds, intended: Keys, fall: FallRule | null): { keys: Keys; touch: NonNullable<Way["touch"]> } | null {
  if (MOVES.some((c) => intended[c])) return null;
  // lavaedge1: the hair only where the brake keeps it; where it does not, the brake as the server's rule alone asks it.
  const grow = wayHair(stateAt, k, bot.entity.position);
  return pushBrakeWith(bot, sim, stateAt, k, intended, fall, grow) ?? (grow > 0 ? pushBrakeWith(bot, sim, stateAt, k, intended, fall, 0) : null);
}

function pushBrakeWith(bot: Bot, sim: Simulator, stateAt: StateAt, k: Kinds, intended: Keys, fall: FallRule | null, grow: number): { keys: Keys; touch: NonNullable<Way["touch"]> } | null {
  const world = memoWorld(bot);
  const own = followWay(bot, sim, world, stateAt, k, intended, false, 1, "letGo", LOOK_TICKS, { fall, grow });
  if (!own.touch) return null;
  const keys = brakeKeys(bot.entity.velocity, bot.entity.yaw);
  if (!keys.forward && !keys.back && !keys.left && !keys.right) return null;
  const held = followWay(bot, sim, world, stateAt, k, keys, false, 1, "brake", LOOK_TICKS, { fall, grow });
  return held.touch ? null : { keys, touch: own.touch };
}

/** A way's harm in words: "touch the lava at x,y,z in n ticks", "fall 21.0 to its death at ...", "fall into the void at ...". */
export function harmWords(t: Way["touch"]): string {
  if (!t) return "come to harm";
  const at = `${t.cell.x},${t.cell.y},${t.cell.z} in ${t.tick} tick${t.tick === 1 ? "" : "s"}`;
  if (t.harm === "fall" && t.hurts && t.over === "half") return `fall ${(t.fall ?? 0).toFixed(1)}, more than half the full health, at ${at}`;
  if (t.harm === "fall" && t.hurts) return `fall ${(t.fall ?? 0).toFixed(1)} in a flight, more than it may (${(t.worst ?? FLIGHT_WORST_FALL) - 1}), at ${at}`;
  if (t.harm === "fall") return `fall ${(t.fall ?? 0).toFixed(1)} to its death at ${at}`;
  if (t.harm === "void") return `fall into the void at ${at}`;
  return `touch the lava at ${at}`;
}

export type ExceptWhy = "in_lava" | "escape_lava" | "pushed" | "riding" | "dead" | "told" | "off" | "steer_back";

export interface LavaGuard {
  /** The keys for the next tick decided now (the end of a physics tick; the emit's wrapper calls it, the lab after its tick). */
  settle(): void;
  /** The intended keys (the steering's). */
  intended(): Keys;
  /** The keys the physics has (the guard's). */
  real(): Keys;
  /**
   * While the guard holds the intended keys back: since when (ms, this stop's first veto), the touch foreseen, where the
   * body was; 12k: the jump the steering's plan made next at the stop (its kind, the latest known in it), for its replan;
   * 12r: `hurts`, a flight's fall too deep for it (FLIGHT_WORST_FALL), not one that kills.
   */
  blocking(): { since: number; last: number; cell: Vec3 | null; from: Vec3; harm: Harm; jump: PlannedJumpKind; hurts?: boolean; over?: "flight" | "half" } | null;
  /** Why the guard stands aside now, or null when it is on. */
  except(): ExceptWhy | null;
  /** Counts for the record: decisions, vetoes, simulated ticks, the time spent (ms). */
  stats(): { checks: number; gated: number; vetoes: number; doomed: number; follows: number; runUps: number; commits: number; pushBrakes: number; simulated: number; ms: number };
}

const guards = new WeakMap<Bot, LavaGuard>();
const told = new WeakMap<Bot, Map<number, string>>();
let toldSeq = 0;

/** The guard of a bot (installLavaGuard), or null. */
export function lavaGuardOf(bot: Bot): LavaGuard | null {
  return guards.get(bot) ?? null;
}

/** Named on purpose: the guard stands aside until the returned function is called ("told"). */
export function allowLavaTouch(bot: Bot, why: string): () => void {
  let m = told.get(bot);
  if (!m) told.set(bot, (m = new Map()));
  const id = ++toldSeq;
  m.set(id, why);
  return () => {
    m.delete(id);
  };
}

/** The switch for measuring (LAVA_GUARD=off: the guard installed, every key let through). */
export const lavaGuardOn = (): boolean => (process.env.LAVA_GUARD ?? "on").trim().toLowerCase() !== "off";

/** Falls weighed too (LAVA_GUARD_FALLS=off: lava only, for measuring). */
export const fallsOn = (): boolean => (process.env.LAVA_GUARD_FALLS ?? "on").trim().toLowerCase() !== "off";

/** 12r: a flight's worst fall held back too (LAVA_GUARD_FLIGHT_FALLS=off: only one that kills, as before, for measuring). */
export const flightFallsOn = (): boolean => (process.env.LAVA_GUARD_FLIGHT_FALLS ?? "on").trim().toLowerCase() !== "off";

/** 14a: a fall that costs more than half the full health held back too (LAVA_GUARD_HALF_FALLS=off: only one that kills, as before, for measuring). */
export const halfFallsOn = (): boolean => (process.env.LAVA_GUARD_HALF_FALLS ?? "on").trim().toLowerCase() !== "off";

export interface GuardOptions {
  /** Called when the guard lets go of keys the steering pressed (nav.ts: keysLetGo, read by the reflexes' walks). */
  onLetGo?: () => void;
  /** Wrap bot.emit so the decision comes after every physicsTick listener (false in the lab: it calls settle itself). */
  hookEmit?: boolean;
  /** Keys set between two ticks decided at once, in a microtask (default: as hookEmit; the lab's walk sets its keys in its tick). */
  between?: boolean;
  /** The parkour jump the walk's plan takes next (nav.ts: jumps.ts plannedJump): its run-up is weighed with the jump at the rim. */
  jumpPlanned?: () => PlannedJumpKind;
  /** A planned drop announced now (nav.ts: fallBreak.ts dropExpected, set by drops.ts takeDrop): its fall is let through. */
  dropAnnounced?: () => boolean;
  /** 11i: the fall reflex steering the body back into the water it was pushed out of (fallBreak.ts steeringBack): its keys go. */
  steeringBack?: () => boolean;
  /** 17e: a step off the body announced itself (nav.ts expectStepOff: the clutch drop's take-off, drops.ts's, a portal's): a flight's fall that hurts is its. */
  stepOffExpected?: () => boolean;
  /** 19h3: the void let through now (nav.ts: voidDeath.ts voidAllowedEvery: the End, a death allowed, none of the means). */
  voidAllowed?: () => boolean;
  /** gap1b (nav.ts: clutchDrop.ts flightDropCatch): a flight's fall the rule holds (17e) that the clutch catches with a block, armed now. */
  flightDrop?: (cell: Vec3, fall: number) => boolean;
}

/**
 * Installs the guard on `bot`: its key API (setControlState, getControlState, clearControlStates, controlState, look)
 * reads and writes the intended keys; the physics' keys are the guard's (mineflayer's own setControlState, from before
 * this, writes them). Once per bot.
 */
export function installLavaGuard(bot: Bot, options: GuardOptions = {}): LavaGuard {
  const existing = guards.get(bot);
  if (existing) return existing;
  const raw = bot.setControlState.bind(bot) as (c: Control, s: boolean) => void;
  const rawGet = typeof bot.getControlState === "function" ? (bot.getControlState.bind(bot) as (c: Control) => boolean) : null;
  const realOf = (c: Control): boolean => {
    try {
      return Boolean(rawGet?.(c));
    } catch {
      return false;
    }
  };
  const real: Keys = { ...NONE };
  for (const c of CONTROLS) real[c] = realOf(c);
  const intended: Keys = { ...real };
  const k = kindsOf(bot.registry);
  const stateAt = stateLookup(bot);
  const sim = bot.physics as unknown as Simulator;
  const stats = { checks: 0, gated: 0, vetoes: 0, doomed: 0, follows: 0, runUps: 0, commits: 0, pushBrakes: 0, simulated: 0, ms: 0 };
  let inTick = false;
  let pending = false;
  let pushedAt = -Infinity;
  let inLavaAt = -Infinity;
  let pushEnded = true;
  let stop: { since: number; last: number; cell: Vec3 | null; from: Vec3; harm: Harm; jump: PlannedJumpKind; hurts?: boolean; over?: "flight" | "half" } | null = null;
  let saidStop = false;
  let commit: Commitment | null = null;
  let saidCommit = false;
  let saidDoomed = false;
  let saidBrake = false;
  let saidWade = false;
  let lookRaw: ((yaw: number, pitch: number, force?: boolean) => Promise<void>) | null = null;
  // The last cell the body stood on or swam in whole (its middle): the retreat's goal.
  let anchor: { x: number; z: number } | null = null;
  const keepAnchor = (): void => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean }) | undefined;
    if (!e?.position) return;
    const p = e.position;
    const cx = Math.floor(p.x) + 0.5;
    const cz = Math.floor(p.z) + 0.5;
    if (Math.abs(p.x - cx) > 0.2 || Math.abs(p.z - cz) > 0.2) return;
    if (e.onGround || (e.isInWater && k.water[stateAt(Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z))] === 1)) anchor = { x: cx, z: cz };
  };
  // The fall the body is in, as the game counts it (what it went down since it last stood; water ends it).
  let fallen = 0;
  let fallY: number | null = null;
  const trackFall = (): void => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean }) | undefined;
    if (!e?.position) return;
    // 19f4: and in a climbable (the game resets the fall's distance there every tick).
    if (e.onGround || e.isInWater || climbsAt(stateAt, k, e.position.x, e.position.y, e.position.z)) fallen = 0;
    // (More than a fall's 3.92 a tick down is no fall: a teleport the forcedMove did not say.)
    else if (fallY !== null && e.position.y < fallY && fallY - e.position.y <= 4) fallen += fallY - e.position.y;
    fallY = e.position.y;
  };
  // A teleport from the server (a test's tp, a pearl's landing, a respawn) starts the count anew, as the game does.
  if (typeof (bot as unknown as { on?: unknown }).on === "function") {
    bot.on("forcedMove", () => {
      fallen = 0;
      fallY = null;
    });
  }
  // An announced drop is the body's until it is down again (the fall reflex takes the announcement when it takes the fall).
  let dropping: "no" | "announced" | "falling" = "no";
  // 14a: `half` false for the push brake (a push is no move of the body's: it keeps to the falls that kill, as 12i's).
  const fallRule = (half = true): FallRule | null => {
    const e = bot.entity;
    const down = !!e && (e.onGround || (e as unknown as { isInWater?: boolean }).isInWater === true);
    if (options.dropAnnounced?.()) dropping = down ? "announced" : "falling";
    else if (dropping === "announced") dropping = down ? "no" : "falling";
    else if (dropping === "falling" && down) dropping = "no";
    if (!fallsOn() || dropping !== "no") return null;
    const minY = Number((bot.game as unknown as { minY?: number } | undefined)?.minY);
    // 12r: in a flight a fall of FLIGHT_WORST_FALL or more onto ground is held back too; 17e: one that hurts at all
    // (FLIGHT_HURTING_FALL), but for a step off the body announced (the clutch drop's).
    const reacting = reactingOf(bot) ?? "";
    const flight = flightFallsOn() && FLIGHT_STEERING.has(reacting);
    // 14a: whoever steers, a fall that costs more than half the full health is held back too.
    return { health: bot.health, reduction: armourFallReduction(bot), minY: Number.isFinite(minY) ? minY : -64, fallen, ...(flight ? { worstFall: flightWorstFall(reacting, options.stepOffExpected?.() === true) } : {}), ...(half && halfFallsOn() ? { halfOf: FULL_HEALTH } : {}), ...(options.voidAllowed?.() ? { voidAllowed: true } : {}) };
  };

  const setReal = (c: Control, s: boolean): void => {
    if (real[c] === s && realOf(c) === s) return;
    real[c] = s;
    raw(c, s);
  };
  const giveIntended = (): void => {
    for (const c of CONTROLS) setReal(c, intended[c]);
  };
  const exceptNow = (): ExceptWhy | null => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean }) | undefined;
    if (!lavaGuardOn()) return "off";
    if (!e?.position || !(bot.health > 0)) return "dead";
    if ((bot as unknown as { vehicle?: unknown }).vehicle) return "riding";
    if ((told.get(bot)?.size ?? 0) > 0) return "told";
    if (options.steeringBack?.()) return "steer_back";
    if (lavaTouchAt(stateAt, k, e.position)) {
      inLavaAt = Date.now();
      return "in_lava";
    }
    if (reactingOf(bot) === "escape_lava" && Date.now() - inLavaAt < ESCAPE_GRACE_MS) return "escape_lava";
    if (!pushEnded) {
      const age = Date.now() - pushedAt;
      if (age < PUSH_MS || (!e.onGround && age < PUSH_MAX_MS)) return "pushed";
      pushEnded = true;
    }
    return null;
  };
  const settle = (): void => {
    pending = false;
    trackFall();
    keepAnchor();
    const e = bot.entity;
    const why = exceptNow();
    // 12i: a push the steering does not steer in, that would carry the body into lava or a fall that kills: the keys against it
    // where they keep it off (pushBrake); every other push as before, the keys as the steering has them.
    if (why === "pushed" && e?.position && typeof sim?.simulatePlayer === "function" && !MOVES.some((c) => intended[c])) {
      const t0 = performance.now();
      const brake = pushBrake(bot, sim, stateAt, k, intended, fallRule(false));
      stats.ms += performance.now() - t0;
      if (brake) {
        stats.pushBrakes++;
        for (const c of CONTROLS) setReal(c, brake.keys[c]);
        (bot as unknown as { jumpQueued?: boolean }).jumpQueued = false;
        if (!saidBrake) {
          saidBrake = true;
          bot.emit("lava_guard" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "on the ground" : "in the air"} (speed ${Math.hypot(e.velocity.x, e.velocity.z).toFixed(3)}): pushed, it would ${harmWords(brake.touch)}; the keys against the push (${MOVES.filter((c) => brake.keys[c]).join("+")})` as never);
        }
        stop = null;
        commit = null;
        return;
      }
    }
    saidBrake = false;
    if (why || !e?.position || typeof sim?.simulatePlayer !== "function") {
      giveIntended();
      stop = null;
      commit = null;
      return;
    }
    const keyed = MOVES.some((c) => intended[c]);
    const speed = Math.hypot(e.velocity.x, e.velocity.z);
    // At rest with no key: nothing moves the body.
    if (!keyed && e.onGround && speed < AT_REST) {
      giveIntended();
      return;
    }
    stats.checks++;
    const fall = fallRule();
    if (!dangerWithinReach(stateAt, k, e.position, reachOf(speed, keyed), fall)) {
      stats.gated++;
      giveIntended();
      return;
    }
    const t0 = performance.now();
    // lip1: wading with lava or a deadly fall in reach (the gate above): the jump is not pressed (the body stays on the floor,
    // where sneak holds it at an edge; the physics would lift it off, "swimming" in water a ninth of a block deep), but when
    // it is pressed against a block (the step up out of the water).
    const wade = lipKnobs.wade && (intended.jump || real.jump) && !(e as unknown as { isCollidedHorizontally?: boolean }).isCollidedHorizontally && wadesAt(stateAt, k, e.position);
    const keys: Keys = wade ? { ...intended, jump: false } : intended;
    if (wade) {
      (bot as unknown as { jumpQueued?: boolean }).jumpQueued = false;
      if (!saidWade) {
        saidWade = true;
        bot.emit("lava_guard" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "on the ground" : "in the air"}: wading (water one deep on a floor) with lava or a drop in reach: the jump not pressed, the body kept on the floor` as never);
      }
    } else if (!(e as unknown as { isInWater?: boolean }).isInWater) saidWade = false;
    const give = (): void => {
      for (const c of CONTROLS) setReal(c, keys[c]);
    };
    // A jump pressed now is queued by mineflayer's setControlState (a key that goes down); the queue as it will be.
    const queued = Boolean((bot as unknown as { jumpQueued?: boolean }).jumpQueued) || (keys.jump && !real.jump);
    const planned = options.jumpPlanned?.() ?? null;
    const d = decide(bot, sim, stateAt, k, keys, queued, commit, planned, fall, anchor);
    stats.simulated += d.simulated;
    stats.ms += performance.now() - t0;
    if (d.plan === "follow" || d.plan === "runUp") {
      commit = d.commit ? { ...d.commit, keys: { ...d.commit.keys } } : null;
      if (d.plan === "follow") stats.follows++;
      else stats.runUps++;
    } else if (commit) {
      // The commitment's clock: a tick of it gone (a follow-through's in a fall is held to the landing); its jump nearer.
      if (commit.jumpIn !== null) {
        commit.ticks--;
        // Its jump taken: a follow-through of the flight from here (held to the landing), or nothing left.
        if (--commit.jumpIn < 0) commit = commit.ticks > 0 ? { ...commit, jumpIn: null } : null;
      } else if (e.onGround && --commit.ticks <= 0) commit = null;
    }
    if (d.doomed) {
      stats.doomed++;
      if (!saidDoomed) {
        saidDoomed = true;
        bot.emit("lava_guard" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "on the ground" : "in the air"} (speed ${speed.toFixed(3)}): ${MOVES.filter((c) => intended[c]).join("+") || "no key"} would ${harmWords(d.touch)}; nothing keeps it off: the keys as they are` as never);
      }
    } else saidDoomed = false;
    if (d.passed) {
      give();
      if (stop && Date.now() - stop.last > STOP_GAP_MS) {
        stop = null;
        saidStop = false;
      }
      return;
    }
    // gap1b (the owner's word of 2026-12-13 on tobycm1 run 02: a drop of 4 is normal, a block placed before the landing): a flight's
    // fall held for 17e that the clutch catches with its block (options.flightDrop) is let through, the clutch armed for it.
    if (d.touch?.over === "flight" && d.touch.fall !== undefined && options.flightDrop?.(d.touch.cell, d.touch.fall) === true) {
      give();
      return;
    }
    stats.vetoes++;
    if (d.plan === "commit" && d.commit) {
      // The move let through before, held on: its keys and its look (the steering turned from it or let go in its fall).
      stats.commits++;
      for (const c of CONTROLS) setReal(c, d.keys[c]);
      if (!d.keys.jump) (bot as unknown as { jumpQueued?: boolean }).jumpQueued = false;
      if (Math.abs(e.yaw - d.commit.yaw) > 1e-6) {
        if (lookRaw) void lookRaw(d.commit.yaw, e.pitch, true);
        else e.yaw = d.commit.yaw;
      }
      if (!saidCommit) {
        saidCommit = true;
        bot.emit("lava_guard" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "on the ground" : "in the air"}: ${MOVES.filter((c) => intended[c]).join("+") || "no key"} would ${harmWords(d.touch)}; the move let through before held on (${MOVES.filter((c) => d.keys[c]).join("+") || "no key"}, its look)` as never);
      }
      return;
    }
    saidCommit = false;
    if (d.plan === "retreat" && d.commit && Math.abs(e.yaw - d.commit.yaw) > 1e-6) {
      if (lookRaw) void lookRaw(d.commit.yaw, e.pitch, true);
      else e.yaw = d.commit.yaw;
    }
    const pressedBefore = MOVES.some((c) => real[c] && !d.keys[c]);
    for (const c of CONTROLS) setReal(c, d.keys[c]);
    if (!d.keys.jump) (bot as unknown as { jumpQueued?: boolean }).jumpQueued = false;
    const now = Date.now();
    if (!stop || now - stop.last > STOP_GAP_MS) {
      stop = { since: now, last: now, cell: d.touch?.cell ?? null, from: e.position.clone(), harm: d.touch?.harm ?? "lava", jump: planned, ...(d.touch?.hurts ? { hurts: true, ...(d.touch.over ? { over: d.touch.over } : {}) } : {}) };
      saidStop = false;
    } else {
      stop.last = now;
      stop.cell = d.touch?.cell ?? stop.cell;
      stop.harm = d.touch?.harm ?? stop.harm;
      stop.jump = planned ?? stop.jump;
      if (d.touch) {
        stop.hurts = d.touch.hurts === true;
        stop.over = d.touch.over;
      }
    }
    if (pressedBefore || keyed) options.onLetGo?.();
    if (!saidStop) {
      saidStop = true;
      const pressed = MOVES.filter((c) => intended[c]).join("+") || "no key";
      const kept = d.plan === "letGo" ? "every key let go, sneak held" : d.plan === "retreat" ? "back to the last safe cell (its look turned there)" : `braking (${MOVES.filter((c) => d.keys[c]).join("+")})`;
      const t = d.touch;
      bot.emit(
        "lava_guard" as never,
        `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "on the ground" : "in the air"} (speed ${speed.toFixed(3)}): ${pressed} would ${harmWords(t)}; ${kept}` as never
      );
    }
  };
  const between = options.between ?? options.hookEmit !== false;
  const schedule = (): void => {
    if (inTick || pending || !between) return;
    pending = true;
    queueMicrotask(settle);
  };

  // The key API on the intended keys.
  bot.setControlState = ((c: Control, s: boolean) => {
    if (!(c in intended)) {
      raw(c, s);
      return;
    }
    if (intended[c] === s) return;
    intended[c] = s;
    if (inTick) return;
    // Between two ticks: decided before the next one (a microtask, so a walk's keys set together are judged together).
    schedule();
  }) as Bot["setControlState"];
  bot.getControlState = ((c: Control) => intended[c]) as Bot["getControlState"];
  bot.clearControlStates = (() => {
    for (const c of CONTROLS) bot.setControlState(c, false);
  }) as Bot["clearControlStates"];
  const view = {} as Keys;
  for (const c of CONTROLS) {
    Object.defineProperty(view, c, {
      enumerable: true,
      get: () => intended[c],
      set: (s: boolean) => bot.setControlState(c, s)
    });
  }
  Object.defineProperty(bot, "controlState", { configurable: true, enumerable: true, get: () => view, set: () => undefined });
  // A look between two ticks turns the keys held: decided again before the next tick.
  if (typeof bot.look === "function") {
    const look = bot.look.bind(bot);
    lookRaw = look;
    bot.look = ((yaw: number, pitch: number, force?: boolean) => {
      const done = look(yaw, pitch, force);
      if (MOVES.some((c) => intended[c])) schedule();
      return done;
    }) as Bot["look"];
  }
  // A push: a velocity the server sent for the bot, or a blast's.
  const client = bot._client as unknown as { on?: (e: string, f: (p: { entityId?: number }) => void) => void } | undefined;
  // (After mineflayer's own listeners, which are older: the body's velocity is the packet's already.)
  client?.on?.("entity_velocity", (p) => {
    const v = bot.entity?.velocity;
    if (p.entityId === bot.entity?.id && v && Math.hypot(v.x, v.z) >= PUSH_SPEED) {
      pushedAt = Date.now();
      pushEnded = false;
    }
  });
  client?.on?.("explosion", (p) => {
    const k = (p as { playerKnockback?: { x: number; z: number }; playerMotionX?: number; playerMotionZ?: number }) ?? {};
    const push = k.playerKnockback ? Math.hypot(k.playerKnockback.x, k.playerKnockback.z) : Math.hypot(k.playerMotionX ?? 0, k.playerMotionZ ?? 0);
    if (push >= PUSH_SPEED / 4) {
      pushedAt = Date.now();
      pushEnded = false;
    }
  });
  if (options.hookEmit !== false && typeof bot.emit === "function") {
    const emit = bot.emit.bind(bot);
    bot.emit = ((event: string, ...args: unknown[]) => {
      if (event !== "physicsTick") return emit(event as never, ...(args as never[]));
      inTick = true;
      let r: boolean;
      try {
        r = emit(event as never, ...(args as never[]));
      } finally {
        inTick = false;
      }
      settle();
      return r;
    }) as Bot["emit"];
  }
  const guard: LavaGuard = {
    settle,
    intended: () => ({ ...intended }),
    real: () => ({ ...real }),
    blocking: () => (stop && Date.now() - stop.last <= STOP_GAP_MS ? { ...stop } : null),
    except: exceptNow,
    stats: () => ({ ...stats })
  };
  guards.set(bot, guard);
  return guard;
}
