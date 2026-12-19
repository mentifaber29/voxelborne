// Round nm1 (z22a, main 69573e66, test server 1, 138.3 min; docs/phases/nm1.md). The owner's word (2026-12-07, translated): "before
// every hit it should be checked whether the hit would land on an otherwise peaceful mob and make it aggressive; a general rule,
// central in the bot's behaviour; an iron golem too, of course only when that mob is not the actual target. If so, don't strike, or
// aim at the target mob and jump first, so there is no sword sweep."
//
// The case: mc.pearlHunt in a warped forest, the bot in a golden helmet, iron armour, an iron sword and a shield. The enderman watch
// set its boat trap at (2.9, 36.3, -511.3) and the angry enderman walked into it; the hunt's fight at the trap (endermen.ts
// fightTrapped) struck it with bot.attack from its stand 2.5 off, on the ground at full charge, with a calm piglin by the boat: the
// sword's sweep hurt the piglin (the body read it hostile within the second, "stopped: piglin 2 blocks away", knocked to (2.9,
// 37.2, -513.2)), and it struck the bot twice with the shield down (19.8 to 14.8), crossbow piglins after it. At 139.6 min the same
// with a zombified piglin by the next trap. 5j's rule (shield.ts strike: a hit beside a mob to spare made off the ground) held for
// the callers of strike only; some twenty other places call bot.attack straight (the trap's fight, the hunt's first blow, the
// walls, the creeper, the pillar, the lava bridge, the window, the small cubes, the crystals, the dragon).
//
// The rule, under every melee hit of the body: vanilla.ts's bot.attack (enforcePlayerReach) calls sparingSwing after the reach rule.
// - The crosshair: a player clicks the first entity its crosshair meets. The server takes a hit on the entity its packet names
//   (no check of what is between), so the bot could hit through a piglin, a player not. With a mob to spare or a player on the ray
//   from the eyes before the target (the look asked, else the reach rule's point), the look is turned at once to a part of the
//   target's box the ray reaches first (clearPoint; aim.ts's look-first net writes it before the hit, crosshairBlocked), else the
//   hit is held.
// - The sweep: a sword's hit on the ground (vanilla 1.21.11: full charge, not a critical, not a sprint's knockback, on the ground,
//   a sword) hurts every living thing whose box meets the target's widened by 1 across and 0.25 up and down, within 3 of the player
//   (sweepWouldHit, 18l's margin for the client's lag on a piglin). With a mob to spare in that reach the hit is made off the
//   ground: the jump (5j's strike), the hit at the first tick the bot is up, after that tick's movement packet (rising: no sweep,
//   no critical). The charge and the walk's speed are not read: taken to sweep.
// - The mobs to spare: one list (SPARED, 5j's, moved here from shield.ts with 8o's silverfish and 18l's margin; shield.ts reads it
//   from here). The target is never spared for its own hit. A piglin is spared only while the bot wears gold or it is calm by the
//   body's read (threats.ts isProvoked: no blow of it and no hurt of it by the bot within 30 s): without gold an angry piglin is a
//   foe like any other.
// - A held hit is no hit and no error: bot.attack returns as after a hit, so every caller goes on as it would (its cooldown, its
//   shield up after the swing), never standing with the shield down for a hit that is not made. A hit waiting for the jump is
//   dropped when the bot is not up within OFF_GROUND_MS, the shield came up, the target went or out of reach. Each is counted
//   (neutralSwingReport) and told to the trace ("neutral_swing").
// neutralSwingKnobs { crosshair, sweep } (NEUTRAL_SWING=off: both off, the line 69573e66; "crosshair" or "sweep": that one only).
// Measured on the arena: neutralSwing.itest.ts.
//
// Round 28a2 (z28e, docs/phases/28a2.md), the owner's word (2026-12-12, translated): "make sure a blow never hits a mob behind the one
// in front, but the one in front, as with a real player (but not when the one in front is peaceful)". In z28e the blow at #33744
// was held about 10 s, until the death, by #35310 angry at the bot in front of it, an enderman spared as a bystander; and any mob
// not to spare (a zombie in front of a skeleton) was hit through: the packet names the one behind. Now, with frontBlowKnobs.on:
// - The crosshair meets the first entity the game's pick picks (isPickable: every living one, a player, a boat, a minecart, an
//   armour stand, an item frame, a painting, an end crystal, a falling block, lit tnt; not a dropped item, an orb, an arrow or
//   another thrown thing, an area cloud, a display; not the dragon itself, whose parts are hit), the bot's own vehicle and dead
//   bodies aside, before the target on the hit's ray within reach.
// - Hostile to the bot (frontKind: a provoked mob; a hostile one not to spare; an enderman angry at the bot by gaze.ts's shared read,
//   which is no bystander to spare any more): the blow goes to it, its packet names it (`onto`). A blow so made is no hit on the
//   caller's target (blowLanded: the callers' books, 28a's held blow likewise).
// - Peaceful (a mob to spare, an enderman angry at something else among them; an animal, a villager, a player; a never-fought one,
//   the warden) or a thing (a boat, a minecart, an armour stand: never the hunt's trap boat broken): a free part of the target
//   (clearPoint, past every one of them), else held, as nm1.
// - Never a blow at a mob behind the one in front. The sweep's check stays for every one to spare beside the blow's target, the new
//   one in front included (a jump, else held).
// frontBlowKnobs.on (FRONT28A2=off: the line 33c2f132, nm1's crosshair of mobs to spare and players). Counted: report.onto,
// report.things; told to the trace ("neutral_swing"). Measured: front28a2.itest.ts.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { angryForBody } from "./gaze";
import { wearsGold } from "./items";
import { HOSTILE_BY_NAME, isDead, isProvoked, neverFought } from "./threats";

function knobsFromEnv(): { crosshair: boolean; sweep: boolean } {
  const v = (process.env.NEUTRAL_SWING ?? "").trim().toLowerCase();
  if (v === "off" || v === "line") return { crosshair: false, sweep: false };
  if (v === "crosshair") return { crosshair: true, sweep: false };
  if (v === "sweep") return { crosshair: false, sweep: true };
  return { crosshair: true, sweep: true };
}

/** nm1: the two halves of the rule under every hit; off, the line 69573e66 (strike's own jump stays: 5j). */
export const neutralSwingKnobs = knobsFromEnv();

/** 28a2: the blow lands on the one in front (see the top); off (FRONT28A2=off), nm1's crosshair as on the line 33c2f132. */
export const frontBlowKnobs = { on: (process.env.FRONT28A2 ?? "on").trim().toLowerCase() !== "off" };

// ---- the mobs to spare (5j, 8o, 18l; moved from shield.ts in nm1) -----------------------------------------------------------

/** Mobs a sword's sweep must not touch: hurt, they (and their kind round them) turn on the bot, or they are not to be harmed. */
const SPARED = new Set(["zombified_piglin", "piglin", "enderman", "iron_golem", "wolf", "bee", "llama", "trader_llama", "panda", "polar_bear", "dolphin", "goat", "villager", "wandering_trader", "snow_golem"]);
/**
 * 8o (silverfish.ts): a silverfish too, by the knob: hurt and alive a second later, it calls its kind out of the infested
 * stone within 10 across and 5 up and down (vanilla's call for help), and a sweep's 1 hurts every one round the target.
 *
 * 18l (z18e-s6, the line b04da667, 264.7 min, "slain by Zombified Piglin"; docs/phases/18l.md): `margin`, the sweep's reach
 * read with the client's lag on a mob's position. The body sees a mob where the server had it a tick before, and the server
 * sweeps from where the mob is when the blow arrives. At the fortress's spawner (-1652, 63, 1870) mc.blazeCage's fend struck a
 * blaze from the ground with a zombified piglin walking down off the spawner beside it, read 1.60 across from the blaze (the
 * box's edge, 0.3 + 1 + 0.3: out) while it walked 0.28 a tick toward it: at the server it was in, the sweep's 1 hurt it (the
 * death world's piglin at 19.06 of 20), its group turned on the bot, four flights and the death. For the Nether's piglins
 * (LAG_READ: one hurt turns its kind round it on the bot) the reach is widened by `margin` across, up and down and from the
 * bot (3): one that close is spared as one in it, the hit made off the ground. The other mobs to spare are read as before (an
 * enderman's or a silverfish's group fought in a nook or a tunnel where no jump is to be had: not measured with it). 0: the
 * line b04da667 (the exact reach on the client's positions). Measured on the run's place: sweep18l.itest.ts.
 *
 * wolf1 (local-tobycm10 run 02, 8c79cd7b, 8.1 min, "slain by Wolf"; docs/phases/wolf1.md): `wolf`, the same margin for a wolf.
 * mc.gatherFood struck a pig with a stone sword from the ground; a wolf of a pack of four walked toward the pig at 0.5 a
 * position update (every 3 ticks) while the pig walked toward it. The client's last positions had the wolf 0.35 outside the
 * pig's widened box (its edge at z -529.15, the wolf's at -528.8); at the next update the two overlapped. The server's
 * damage events of the blow: the pig and the wolf in the same tick, one swing (the recording). The pack turned on the bot,
 * and the third wolf hunted it for three minutes to its death. Off: wolves read on the client's positions as before.
 */
export const sweepKnobs = { silverfish: true, margin: 0.5, wolf: true };
/** Of a kind to spare (the list, and the silverfish by its knob). */
export function sparedKind(name: string): boolean {
  return SPARED.has(name) || (name === "silverfish" && sweepKnobs.silverfish);
}
/**
 * nm1: a mob to spare now as another's hit's bystander: of a kind to spare, and a piglin only while the bot wears gold or it is
 * calm by the body's read (threats.ts isProvoked: no blow of it and no hurt of it by the bot within 30 s). 28a2 (frontBlowKnobs.on):
 * an enderman angry at the bot (gaze.ts angryForBody) is no bystander to spare; one angry at something else still is.
 */
export function toSpare(bot: Bot, e: Entity): boolean {
  const name = e.name ?? "";
  if (!sparedKind(name)) return false;
  if (name === "piglin" && isProvoked(bot, e) && !wearsGold(bot)) return false;
  if (name === "enderman" && frontBlowKnobs.on && angryForBody(bot, e)) return false;
  return true;
}

// ---- 28a2: what the crosshair picks, and the one in front -------------------------------------------------------------------

/** Living kinds as the game data files them (minecraft-data's `type`): every one of them caught by the aim. */
const LIVING_TYPES = new Set(["mob", "hostile", "animal", "passive", "ambient", "water_creature", "player", "living"]);
/** Things that are no living mob and that the game's pick picks all the same (isPickable). */
const PICKED_THINGS = /(_boat|_raft|minecart)$|^(end_crystal|item_frame|glow_item_frame|painting|leash_knot|interaction|falling_block|tnt)$/;

/** 28a2 (pure): whether the game's entity pick picks one of this name and type (the dragon's parts are hit, not the dragon). */
export function aimCatches(name: string | undefined, type: string | undefined): boolean {
  if (!name || name === "ender_dragon") return false;
  return LIVING_TYPES.has(type ?? "") || PICKED_THINGS.test(name);
}

/** 28a2: the one in front: hostile to the bot (the blow goes to it), peaceful, or a thing (both: a free part of the target, else held). */
export type FrontKind = "hostile" | "peaceful" | "thing";

/** 28a2 (pure): the kind of the one in front, from what the body reads of it. */
export function frontKindOf(r: { name: string; type: string; provoked: boolean; spared: boolean }): FrontKind {
  if (r.type === "player") return "peaceful";
  // An armour stand and a mannequin are filed "living" by the game data: things, as a boat is.
  if (!LIVING_TYPES.has(r.type) || r.type === "living") return "thing";
  if (neverFought(r.name)) return "peaceful";
  if (r.provoked) return "hostile";
  if (r.spared) return "peaceful";
  return r.type === "hostile" || HOSTILE_BY_NAME.has(r.name) ? "hostile" : "peaceful";
}

/** 28a2: the kind of the one in front on the bot: provoked (threats.ts), a mob to spare (toSpare: an enderman angry at the bot is none). */
export function frontKind(bot: Bot, e: Entity): FrontKind {
  const type = String((e as { type?: unknown }).type ?? "");
  return frontKindOf({ name: e.name ?? "", type, provoked: type !== "player" && isProvoked(bot, e), spared: type !== "player" && toSpare(bot, e) });
}
/** 18l: the mobs to spare read with sweepKnobs.margin. */
const LAG_READ = new Set(["zombified_piglin", "piglin"]);
/** 18l, wolf1: whether a mob to spare of this name is read with sweepKnobs.margin (the wolf by sweepKnobs.wolf). */
export function lagRead(name: string): boolean {
  return LAG_READ.has(name) || (name === "wolf" && sweepKnobs.wolf);
}

/**
 * A mob the sword's sweep would hurt if the bot struck `target` now (vanilla's rule: a full-charge
 * sword hit on the ground, not sprinting, not a critical, also hits every living thing whose box
 * meets the target's box widened by 1 across and 0.25 up and down, within 3 of the player): a
 * zombified piglin beside a blaze at the spawner. 5j, n3 at the bisect fortress twice: the defend
 * reflex's hits on a blaze 1.4 and 2.7 blocks off, then "attacked by zombified_piglin", the group
 * after it, and a death each time with the rods. nm1: the mobs to spare by toSpare.
 */
export function sweepWouldHit(bot: Bot, target: Entity): Entity | null {
  const tw = (target.width ?? 0.6) / 2;
  const th = target.height ?? 1.8;
  for (const e of Object.values(bot.entities)) {
    if (e === target || e === bot.entity || !e.name || !e.position || !target.position || !toSpare(bot, e)) continue;
    // 18l: the client's lag on a piglin's position (sweepKnobs.margin; 0 the line); wolf1: on a wolf's (sweepKnobs.wolf).
    const m = lagRead(e.name) ? Math.max(0, sweepKnobs.margin) : 0;
    const ew = (e.width ?? 0.6) / 2;
    const eh = e.height ?? 1.8;
    if (Math.abs(e.position.x - target.position.x) >= tw + 1 + ew + m || Math.abs(e.position.z - target.position.z) >= tw + 1 + ew + m) continue;
    if (e.position.y >= target.position.y + th + 0.25 + m || e.position.y + eh <= target.position.y - 0.25 - m) continue;
    if (e.position.distanceTo(bot.entity.position) >= 3 + m) continue;
    return e;
  }
  return null;
}

// ---- the crosshair (pure) -------------------------------------------------------------------------------------------

/** A player's reach to an entity, from the eyes (vanilla.ts ENTITY_INTERACTION_RANGE). */
export const HIT_REACH = 3;
/** A box as the game has an entity's: its feet's middle `position`, `width` across, `height` up. */
export interface Box {
  min: Vec3;
  max: Vec3;
}
export interface Blocker {
  id: number;
  name: string;
  box: Box;
  /** 28a2: its kind as the one in front (frontBlowKnobs.on); nm1's blockers are all held ones. */
  kind?: FrontKind;
}

export function boxOfEntity(e: { position: Vec3; width?: number; height?: number }): Box {
  const half = (e.width ?? 0.6) / 2;
  return { min: e.position.offset(-half, 0, -half), max: e.position.offset(half, e.height ?? 1.8, half) };
}

/** The distance along the unit ray `dir` from `from` at which it enters `box` (0 from inside it), or null when it misses. */
export function rayEntry(from: Vec3, dir: Vec3, box: Box): number | null {
  let tIn = -Infinity;
  let tOut = Infinity;
  for (const a of ["x", "y", "z"] as const) {
    if (Math.abs(dir[a]) < 1e-12) {
      if (from[a] < box.min[a] || from[a] > box.max[a]) return null;
      continue;
    }
    let t1 = (box.min[a] - from[a]) / dir[a];
    let t2 = (box.max[a] - from[a]) / dir[a];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tIn = Math.max(tIn, t1);
    tOut = Math.min(tOut, t2);
  }
  if (tIn > tOut || tOut < 0) return null;
  return Math.max(0, tIn);
}

/** mineflayer's look (radians: yaw 0 north, pitch up positive) as a unit vector. */
export function directionOf(yaw: number, pitch: number): Vec3 {
  return new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/** The look from `eyes` at `point` (mineflayer's lookAt). */
export function lookAtPoint(eyes: Vec3, point: Vec3): { yaw: number; pitch: number } {
  const d = point.minus(eyes);
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
}

/**
 * nm1 (pure): the blocker the crosshair meets on the ray from `eyes` along `dir` before it meets the target's box (`tTarget`
 * along it), within `reach`; a tie counts as before (either may be the one clicked). Null: the target first.
 */
export function blockerOnRay(eyes: Vec3, dir: Vec3, tTarget: number, blockers: readonly Blocker[], reach = HIT_REACH): (Blocker & { distance: number }) | null {
  let best: (Blocker & { distance: number }) | null = null;
  for (const b of blockers) {
    const t = rayEntry(eyes, dir, b.box);
    if (t === null || t > reach + 1e-9 || t > tTarget + 1e-6) continue;
    if (!best || t < best.distance) best = { ...b, distance: t };
  }
  return best;
}

/** Points on the target's box to try, a 5 by 5 grid on each face turned to the eyes, nearest to `from` (the aim asked) first. */
export function boxPoints(eyes: Vec3, box: Box, from?: Vec3): Vec3[] {
  const fr = [0.5, 0.3, 0.7, 0.15, 0.85];
  const out: Vec3[] = [];
  const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;
  for (const axis of ["x", "y", "z"] as const) {
    const side = eyes[axis] < box.min[axis] ? box.min[axis] : eyes[axis] > box.max[axis] ? box.max[axis] : null;
    if (side === null) continue;
    const [u, v] = (["x", "y", "z"] as const).filter((a) => a !== axis);
    for (const fu of fr) {
      for (const fv of fr) {
        const p = new Vec3(0, 0, 0);
        p[axis] = side;
        p[u] = lerp(box.min[u], box.max[u], fu);
        p[v] = lerp(box.min[v], box.max[v], fv);
        out.push(p);
      }
    }
  }
  if (!from) return out;
  const want = from.minus(eyes).normalize();
  const angle = (p: Vec3): number => -p.minus(eyes).normalize().dot(want);
  return out.sort((a, b) => angle(a) - angle(b));
}

/**
 * nm1 (pure): a point of the target's box the crosshair meets first from `eyes`: the ray to it enters the box within `reach`,
 * no blocker before it, and `free` (no block in the way: the reach rule's ray). The one nearest to `from` (the aim asked) first;
 * null when there is none.
 */
export function clearPoint(eyes: Vec3, box: Box, blockers: readonly Blocker[], free: (p: Vec3) => boolean, from?: Vec3, reach = HIT_REACH): Vec3 | null {
  for (const p of boxPoints(eyes, box, from)) {
    const d = p.minus(eyes);
    const len = d.norm();
    if (len < 1e-6) continue;
    const dir = d.scaled(1 / len);
    const t = rayEntry(eyes, dir, box);
    if (t === null || t > reach) continue;
    if (blockerOnRay(eyes, dir, t, blockers, reach)) continue;
    if (!free(p)) continue;
    return p;
  }
  return null;
}

/** A ghast's fireball and the wind charges: a hit turns them back and ends there (vanilla's deflect, before any sweep). */
const DEFLECTED = new Set(["fireball", "wind_charge", "breeze_wind_charge"]);

/**
 * nm1 (pure): whether a hit now would sweep by what the client knows: on the ground (not riding), a sword in the hand, a target
 * the hit hurts (a fireball is turned back, no sweep: ghastHitBack.ts's hit is made as it is). Vanilla's other conditions (full
 * charge, not a critical, not a sprint's knockback, the walk within the speed) are not read: taken to sweep.
 */
export function wouldSweep(onGround: boolean, held: string | null | undefined, riding = false, target?: string): boolean {
  if (target && DEFLECTED.has(target)) return false;
  return onGround && !riding && !!held && held.endsWith("_sword");
}

// ---- on the bot -------------------------------------------------------------------------------------------------------

/**
 * The blockers of a hit at `target`: the mobs to spare (toSpare) and the players, the target and the bot aside, near the eyes.
 * 28a2 (frontBlowKnobs.on): every entity the crosshair catches in the game (aimCatches), each with its kind as the one in front; the bot's own
 * vehicle and dead bodies aside.
 */
export function blockersOf(bot: Bot, target: { id: number }, eyes: Vec3, within = HIT_REACH + 3): Blocker[] {
  const out: Blocker[] = [];
  const vehicle = (bot as unknown as { vehicle?: { id?: number } | null }).vehicle?.id;
  for (const e of Object.values(bot.entities)) {
    if (e === bot.entity || e.id === target.id || !e.position || (e as { isValid?: boolean }).isValid === false) continue;
    if (frontBlowKnobs.on) {
      const type = String((e as { type?: unknown }).type ?? "");
      if (e.id === vehicle || !aimCatches(e.name, type)) continue;
      if (type !== "player" && LIVING_TYPES.has(type) && isDead(bot, e)) continue;
      if (e.position.distanceTo(eyes) > within) continue;
      out.push({ id: e.id, name: type === "player" ? (e.username ?? "player") : (e.name ?? "?"), box: boxOfEntity(e), kind: frontKind(bot, e) });
      continue;
    }
    const player = (e as { type?: string }).type === "player";
    if (!player && !toSpare(bot, e)) continue;
    if (!player && isDead(bot, e)) continue;
    if (e.position.distanceTo(eyes) > within) continue;
    out.push({ id: e.id, name: player ? (e.username ?? "player") : (e.name ?? "?"), box: boxOfEntity(e) });
  }
  return out;
}

/**
 * nm1, for aim.ts's look-first net: whether a hit's look from `eyes` along `dir`, entering the target `e` at `t`, meets a mob to
 * spare or a player first (28a2, frontBlowKnobs.on: any entity the pick picks). With the crosshair knob off: never (the line's net).
 */
export function crosshairBlocked(bot: Bot, eyes: Vec3, dir: Vec3, t: number, e: { id: number }): boolean {
  if (!neutralSwingKnobs.crosshair) return false;
  return blockerOnRay(eyes, dir, t, blockersOf(bot, e, eyes)) !== null;
}

/** What vanilla.ts gives the rule for one hit. */
export interface SwingSeam {
  /** The target's box where the client has it (a dragon's part too), or null. */
  box(): Box | null;
  /** The eyes, as the reach rule reads them. */
  eyes(): Vec3;
  /** The reach rule's point on the target (a ray from the eyes that reaches it free of blocks), or null. */
  point(): Vec3 | null;
  /** No block on the ray from `from` to `to`. */
  free(from: Vec3, to: Vec3): boolean;
  /** Why a player could not hit it now (the reach rule), or null. */
  refusal(): string | null;
  /** The hit's packet: mineflayer's own attack, at the target or (28a2) at the one in front that the blow goes to. */
  hit(other?: Entity): void;
}

/** A hit waits this long at most for the jump (boatSweep.ts OFF_GROUND_MS: a jump is up in 2 or 3 ticks). */
export const OFF_GROUND_MS = 700;
/** A line in the trace for the same kind of decision at the same target at most this often. */
const SAY_MS = 5000;

export interface NeutralSwingReport {
  /** Hits made as asked. */
  asIs: number;
  /** Hits made with the look turned to a part of the target the crosshair meets first. */
  reaimed: number;
  /** Hits made off the ground, a mob to spare in the sweep's reach. */
  offGround: number;
  /** Hits not made: a mob to spare or a player in the crosshair with no clear part; no jump within OFF_GROUND_MS; the shield up at the jump's hit; the target gone or out of reach by then. */
  held: { crosshair: number; noJump: number; shield: number; gone: number };
  /** Hits made with a mob to spare or a player on the crosshair before the target (the line's; 0 with the crosshair knob on). */
  through: number;
  /** Hits made on the ground with a mob to spare in the sweep's reach (the line's; 0 with the sweep knob on). */
  swept: number;
  /** 28a2: blows that went to the one in front, hostile to the bot, not the target asked. */
  onto: number;
  /** 28a2: verdicts with a thing first in the crosshair (a boat, a minecart, an armour stand...): aimed past it or held. */
  things: number;
}

/** 28a2: the last blow asked of the rule: at whom, and on whom it landed (null: held, or waiting for its jump). */
export interface LastBlow {
  asked: number;
  landed: number | null;
  at: number;
}

interface Pending {
  target: Entity;
  seam: SwingSeam;
  until: number;
  spared: string;
}

interface SwingState {
  pending: Pending | null;
  listener: (() => void) | null;
  jumped: boolean;
  report: NeutralSwingReport;
  said: Map<string, number>;
  last: LastBlow | null;
}

const STATES = new WeakMap<Bot, SwingState>();

function stateOf(bot: Bot): SwingState {
  let s = STATES.get(bot);
  if (!s) {
    s = { pending: null, listener: null, jumped: false, report: emptyReport(), said: new Map(), last: null };
    STATES.set(bot, s);
  }
  return s;
}

function emptyReport(): NeutralSwingReport {
  return { asIs: 0, reaimed: 0, offGround: 0, held: { crosshair: 0, noJump: 0, shield: 0, gone: 0 }, through: 0, swept: 0, onto: 0, things: 0 };
}

/** nm1: what the rule did on this bot (for a test and the record). */
export function neutralSwingReport(bot: Bot): NeutralSwingReport {
  const r = stateOf(bot).report;
  return { ...r, held: { ...r.held } };
}

/** nm1: the count begun anew (a test's rep). */
export function resetNeutralSwing(bot: Bot): void {
  const s = stateOf(bot);
  s.report = emptyReport();
  s.said.clear();
  s.last = null;
}

/** 28a2: the last blow asked of the rule on this bot, or null. */
export function lastBlow(bot: Bot): LastBlow | null {
  const last = stateOf(bot).last;
  return last ? { ...last } : null;
}

/**
 * 28a2: the callers' books: whether the blow asked at `targetId` since `since` landed on it (not held, not gone to the one in front,
 * not waiting for its jump). With frontBlowKnobs off: true (the line counted every blow asked).
 */
export function blowLanded(bot: Bot, targetId: number, since: number): boolean {
  if (!frontBlowKnobs.on) return true;
  const last = stateOf(bot).last;
  return !!last && last.at >= since && last.asked === targetId && last.landed === targetId;
}

function noteBlow(s: SwingState, asked: number, landed: number | null): void {
  s.last = { asked, landed, at: Date.now() };
}

function say(bot: Bot, s: SwingState, key: string, text: string): void {
  const now = Date.now();
  if ((s.said.get(key) ?? 0) > now - SAY_MS) return;
  s.said.set(key, now);
  if (s.said.size > 64) s.said.delete(s.said.keys().next().value as string);
  (bot as unknown as { emit(event: string, data: unknown): void }).emit("neutral_swing", text);
}

function nameOf(e: { id: number; name?: string }): string {
  return `${e.name ?? "entity"} #${e.id}`;
}

function letGoOfOwnJump(bot: Bot, s: SwingState): void {
  if (!s.jumped) return;
  s.jumped = false;
  bot.setControlState("jump", false);
}

function stopWaiting(bot: Bot, s: SwingState): void {
  s.pending = null;
  if (s.listener) {
    bot.removeListener("physicsTick", s.listener);
    s.listener = null;
  }
}

/**
 * The crosshair's verdict: go (the look as asked, or turned to `look`; 28a2: or `onto` the one in front, hostile to the bot), or
 * held (`blocker` with no clear part).
 */
type Aim = { go: true; look: Vec3 | null; through: Blocker | null; onto?: Blocker; first?: Blocker } | { go: false; blocker: Blocker };

function crosshair(bot: Bot, target: Entity, seam: Pick<SwingSeam, "box" | "eyes" | "point" | "free">): Aim {
  const box = seam.box();
  if (!box) return { go: true, look: null, through: null };
  const eyes = seam.eyes();
  const blockers = blockersOf(bot, target, eyes);
  if (blockers.length === 0) return { go: true, look: null, through: null };
  // The ray the hit goes along: the look asked when it meets the target's box within reach, else the reach rule's point.
  const asked = directionOf(bot.entity.yaw, bot.entity.pitch);
  const tAsked = rayEntry(eyes, asked, box);
  let dir = asked;
  let t = tAsked;
  let aimed: Vec3 | undefined = tAsked !== null && tAsked <= HIT_REACH ? eyes.plus(asked.scaled(tAsked)) : undefined;
  if (!aimed) {
    const p = seam.point();
    if (!p) return { go: true, look: null, through: null };
    const d = p.minus(eyes);
    dir = d.normalize();
    t = rayEntry(eyes, dir, box) ?? d.norm();
    aimed = p;
  }
  const blocker = blockerOnRay(eyes, dir, t ?? HIT_REACH, blockers);
  if (!blocker) return { go: true, look: null, through: null };
  if (!neutralSwingKnobs.crosshair) return { go: true, look: null, through: blocker };
  // 28a2: the one in front hostile to the bot (and no block before it on the ray): the blow goes to it, as a player's click would.
  if (frontBlowKnobs.on && blocker.kind === "hostile" && seam.free(eyes, eyes.plus(dir.scaled(blocker.distance)))) {
    // The ray of the reach rule's point, not the look asked: the look turned onto it first (a player's crosshair is on it).
    return { go: true, look: dir === asked ? null : eyes.plus(dir.scaled(blocker.distance + 0.05)), through: null, onto: blocker };
  }
  const clear = clearPoint(eyes, box, blockers, (p) => seam.free(eyes, p), aimed);
  return clear ? { go: true, look: clear, through: null, first: blocker } : { go: false, blocker };
}

/**
 * 28a (heldShield.ts, docs/phases/28a.md): the crosshair's verdict on a hit at `target` now, nothing turned, sent or counted: the
 * mob to spare or player that holds it (before it on the ray, no part of the target free past it), or null (the hit would go, as
 * asked or turned past one). With the crosshair knob off: null (the line's hit goes through).
 */
export function heldByCrosshair(bot: Bot, target: Entity, seam: Pick<SwingSeam, "box" | "eyes" | "point" | "free">): Blocker | null {
  const aim = crosshair(bot, target, seam);
  return aim.go ? null : aim.blocker;
}

/** 28a2: the one in front, hostile to the bot, that a blow at `target` now would go to; null: none (the target's, turned, or held). */
export function frontOnto(bot: Bot, target: Entity, seam: Pick<SwingSeam, "box" | "eyes" | "point" | "free">): Blocker | null {
  const aim = crosshair(bot, target, seam);
  return aim.go && aim.onto ? aim.onto : null;
}

/** Turns the look asked to `point` at once (aim.ts's net writes it before the hit); false when the look taken misses it after all. */
function turnTo(bot: Bot, target: Entity, seam: SwingSeam, point: Vec3): boolean {
  const eyes = seam.eyes();
  const look = lookAtPoint(eyes, point);
  void bot.look(look.yaw, look.pitch, true).catch(() => undefined);
  const box = seam.box();
  if (!box) return false;
  const dir = directionOf(bot.entity.yaw, bot.entity.pitch);
  const t = rayEntry(eyes, dir, box);
  return t !== null && t <= HIT_REACH && !blockerOnRay(eyes, dir, t, blockersOf(bot, target, eyes));
}

/** The hit now, the crosshair read (turned, gone to the one in front, or held); true when a blow was made (on whom: s.last). */
function hitNow(bot: Bot, s: SwingState, target: Entity, seam: SwingSeam, kind: "asIs" | "offGround"): boolean {
  const aim = crosshair(bot, target, seam);
  if (!aim.go) {
    s.report.held.crosshair += 1;
    if (aim.blocker.kind === "thing") s.report.things += 1;
    noteBlow(s, target.id, null);
    say(bot, s, `x${target.id}`, `a hit at ${nameOf(target)} held: ${nameOf(aim.blocker)} in the crosshair before it, no part of it free to aim at`);
    return false;
  }
  // 28a2: the one in front, hostile to the bot, takes the blow (never the one behind it).
  if (aim.onto) {
    const other = bot.entities[aim.onto.id];
    if (other) {
      if (aim.look) {
        const l = lookAtPoint(seam.eyes(), aim.look);
        void bot.look(l.yaw, l.pitch, true).catch(() => undefined);
      }
      s.report.onto += 1;
      noteBlow(s, target.id, other.id);
      say(bot, s, `o${target.id}`, `a hit at ${nameOf(target)} went to ${nameOf(aim.onto)} in the crosshair before it (hostile to the bot)`);
      seam.hit(other);
      return true;
    }
  }
  if (aim.first?.kind === "thing") s.report.things += 1;
  if (aim.look) {
    if (!turnTo(bot, target, seam, aim.look)) {
      s.report.held.crosshair += 1;
      noteBlow(s, target.id, null);
      say(bot, s, `x${target.id}`, `a hit at ${nameOf(target)} held: a mob to spare or a player in the crosshair before it, the look turned off it missed`);
      return false;
    }
    s.report.reaimed += 1;
    say(bot, s, `r${target.id}`, `a hit at ${nameOf(target)} aimed past a mob to spare or a player in the crosshair, at (${aim.look.x.toFixed(1)}, ${aim.look.y.toFixed(1)}, ${aim.look.z.toFixed(1)})`);
  } else s.report[kind] += 1;
  if (aim.through) s.report.through += 1;
  noteBlow(s, target.id, target.id);
  seam.hit();
  return true;
}

/**
 * nm1: one melee hit at `target` under the rule (see the top): at once (the look turned past a mob to spare in the crosshair, if
 * one is), from a jump at the first tick the bot is up (a mob to spare in the sweep's reach), or held. Returns at once; never
 * throws for the rule.
 */
export function sparingSwing(bot: Bot, target: Entity, seam: SwingSeam): void {
  const s = stateOf(bot);
  // A newer hit takes the place of one waiting for its jump (the jump kept).
  stopWaiting(bot, s);
  const riding = !!(bot as unknown as { vehicle?: unknown }).vehicle;
  // 28a2: the blow's own target for the sweep: the one in front that it goes to, hostile to the bot (its neighbours to spare kept).
  const front = frontBlowKnobs.on ? crosshair(bot, target, seam) : null;
  const struckAt = front?.go && front.onto ? (bot.entities[front.onto.id] ?? target) : target;
  const sweeping = wouldSweep(bot.entity.onGround, bot.heldItem?.name, riding, struckAt.name);
  const spared = sweeping ? sweepWouldHit(bot, struckAt) : null;
  if (!spared || !neutralSwingKnobs.sweep) {
    if (spared) s.report.swept += 1;
    letGoOfOwnJump(bot, s);
    hitNow(bot, s, target, seam, "asIs");
    return;
  }
  // The hit from a jump: up at the next tick, the hit after that tick's movement packet (5j's strike, made by the rule).
  if (!s.jumped) {
    s.jumped = true;
    bot.setControlState("jump", true);
  }
  const pending: Pending = { target, seam, until: Date.now() + OFF_GROUND_MS, spared: nameOf(spared) };
  s.pending = pending;
  noteBlow(s, target.id, null);
  say(bot, s, `j${target.id}`, `a hit at ${nameOf(target)} made from a jump: ${pending.spared} in the sweep's reach`);
  const onTick = (): void => {
    if (s.pending !== pending) return;
    if (Date.now() > pending.until) {
      stopWaiting(bot, s);
      letGoOfOwnJump(bot, s);
      s.report.held.noJump += 1;
      say(bot, s, `n${target.id}`, `a hit at ${nameOf(target)} held: no jump within ${OFF_GROUND_MS} ms, ${pending.spared} in the sweep's reach`);
      return;
    }
    if (bot.entity.onGround) return;
    // After this tick's movement packet (mineflayer writes it right after the tick's handlers): the server has the bot up.
    queueMicrotask(() => {
      if (s.pending !== pending) return;
      stopWaiting(bot, s);
      fireOffGround(bot, s, pending);
    });
  };
  s.listener = onTick;
  bot.on("physicsTick", onTick);
}

function fireOffGround(bot: Bot, s: SwingState, p: Pending): void {
  const { target, seam } = p;
  const gone = !bot.entities[target.id] || (target as { isValid?: boolean }).isValid === false || isDead(bot, target);
  const why = gone ? "it is gone" : seam.refusal();
  if (why) {
    letGoOfOwnJump(bot, s);
    s.report.held.gone += 1;
    say(bot, s, `g${target.id}`, `a hit at ${nameOf(target)} from a jump not made: ${why}`);
    return;
  }
  // The hand that holds the shield up does not strike (a caller raised it meanwhile).
  if (bot.usingHeldItem) {
    letGoOfOwnJump(bot, s);
    s.report.held.shield += 1;
    say(bot, s, `s${target.id}`, `a hit at ${nameOf(target)} from a jump not made: the shield up by then`);
    return;
  }
  letGoOfOwnJump(bot, s);
  hitNow(bot, s, target, seam, "offGround");
}
