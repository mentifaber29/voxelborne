// Round 28a (z28e, snap-c8d85c7e, test server 5, 227.8 min, "slain by Enderman" in the Nether at (532, 68, -158) during
// mc.pearlHunt in a warped forest; docs/phases/28a.md). The owner's word (2026-12-12, translated): "And when a blow is held, he has
// to raise the shield when he fights endermen, so that he is not hit then. He must not strike through a mob at the one behind it:
// the server allows it, but it is not a normal player's behaviour."
//
// The case: a golden helmet, iron chestplate and leggings, diamond boots, a diamond sword and the shield in the off hand; three
// endermen angry at the bot by the game's own flag (the world's save: two with anger_end_time -1 at the death place, forgiven at
// the death; the third 31 below with the bot as angry_at), one of them (#35310) read "neutral" by the body (never hit by it nor
// hitting it, threats.ts isProvoked) and always between the bot and the enderman fought. nm1 (neutralSwing.ts) held the blows
// behind it ("a hit at enderman #34256 held: enderman #35310 in the crosshair before it", and #33744 so in fight_close). nm1's
// header promises that a held hit never stands the shield down, but the fights lower it BEFORE the hit is asked for
// (endermanFight.ts and shield.ts fightMeleeWithShield: lower(), then strike()), a held hit counts as made (strike true: the
// cooldown begun anew, "3 hits"), the shield up again only 100 or 150 ms later and its 5 ticks (vanilla: a shield blocks from
// its 5th tick in use) begun anew: some 350 to 450 ms open for each held blow, every 650 ms in fight_close's window (open while
// the enderman swung in 700 ms or was quiet 1.5 s). strike's own jump (5j: #35310 in the sweep's reach) kept it down longer, and
// the shield faced the enderman fought, so a second one's blows from 98 and 104 degrees off went past it "up" (vanilla blocks
// within 90 degrees of the head's yaw). Health 20 to 0 in 10 s: 7 blows named by the server (4 with the shield down, 3 with it
// "up", two of them read 98 and 104 degrees off the facing), 4 more unnamed (within 10 ticks of a blocked one: no damage_event),
// about 12 blocked (the shield's 60 durability).
//
// The rule, in the two fights that ran (endermanFight.ts fightEnderman: the defend reaction and the hunt's; shield.ts
// fightMeleeWithShield for an enderman: fight_close through fightWithShield): before a blow at an enderman in reach, nm1's
// crosshair is read without the hit (vanilla.ts blowHeldAt). Held, no blow is tried: no lower, no jump, no count, the cooldown
// not begun; the shield up (raised if down, never raised anew while up), faced toward the endermen that strike (guardFacing:
// the middle of the smallest arc that holds every angry one at hand and the one fought, while that arc is GUARD_ARC_DEG or less;
// else the one that struck last, else the nearest); the look at their feet's height (no enderman's eyes looked into). Free
// again, the fight strikes as before, at full charge (the held blows sent nothing, the cooldown runs from the last real blow).
// nm1 stays: no blow through a mob to spare, none swept into one; endermen are fought, never fled from (15c).
// heldShieldKnobs.on (HELD28A=off: the line, the fights as before 28a). Trace-only words: "neutral_swing" (runner.ts), no
// model-facing text. Measured on the arena: heldShield28a.itest.ts.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { angryForBody } from "./gaze";
import type { Blocker } from "./neutralSwing";
import { isDead, recentHits } from "./threats";
import { blowHeldAt } from "./vanilla";

/** 28a: the guard of a held blow; off (HELD28A=off), the fights as before 28a. */
export const heldShieldKnobs = { on: (process.env.HELD28A ?? "on").trim().toLowerCase() !== "off" };

/** An enderman this near across (its feet 2 under to 2.5 over the bot's) can strike soon: faced by the guard if it is angry. */
export const STRIKE_NEAR = 3;
/** Strikers within an arc this wide are all faced by its middle: vanilla's shield blocks within 90 degrees each side, 15 kept. */
export const GUARD_ARC_DEG = 150;
/** A hit on the bot this fresh names the striker faced first when the arc is too wide. */
export const STRUCK_MS = 2000;
/** The guard's look: this far out toward the facing, this high over the bot's feet (11v's look at an enderman's feet: 0.3). */
const LOOK_OUT = 2;
const LOOK_UP = 0.3;
/** A would-be blow is counted at most this often (the fights' cooldown: endermanFight.ts OUR_COOLDOWN_MS). */
const BLOW_MS = 650;
/** A guard tick this long after the last begins a new spell (and its line in the trace). */
const SPELL_GAP_MS = 500;
/** The trace's line for the same target at most this often (nm1's SAY_MS). */
const SAY_MS = 5000;

/** A striker as the guard reads it: its place across from the bot, its distance, and when it last hit the bot (0: not lately). */
export interface Striker {
  id: number;
  dx: number;
  dz: number;
  struck: number;
}

/** The bearing of a point across from the bot, in degrees: atan2(dx, dz) (0 south, 90 east, 180 north, -90 west). */
export function bearingOf(dx: number, dz: number): number {
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}

/** Degrees into [0, 360). */
function norm360(a: number): number {
  return ((a % 360) + 360) % 360;
}

/** How far apart two bearings are, 0 to 180. */
export function bearingApart(a: number, b: number): number {
  const d = Math.abs(norm360(a) - norm360(b));
  return d > 180 ? 360 - d : d;
}

/** The smallest arc that holds every bearing: where it begins (going round with the bearings) and how wide it is. Pure. */
export function coveringArc(bearings: readonly number[]): { from: number; width: number } | null {
  if (bearings.length === 0) return null;
  const b = bearings.map(norm360).sort((x, y) => x - y);
  // The widest gap between neighbours (round the circle) is what the arc leaves out.
  let gap = b[0] + 360 - b[b.length - 1];
  let from = b[0];
  for (let i = 1; i < b.length; i++) {
    const g = b[i] - b[i - 1];
    if (g > gap) {
      gap = g;
      from = b[i];
    }
  }
  return { from, width: 360 - gap };
}

/**
 * 28a (pure): the bearing to face the shield toward while a blow is held: the middle of the smallest arc that holds every
 * striker while it is `arcDeg` wide or less; else the one that struck last (its hit within STRUCK_MS of `now`), else the
 * nearest. Null with none.
 */
export function guardFacing(strikers: readonly Striker[], now: number, arcDeg = GUARD_ARC_DEG): number | null {
  if (strikers.length === 0) return null;
  const arc = coveringArc(strikers.map((s) => bearingOf(s.dx, s.dz)));
  if (arc && arc.width <= arcDeg) return norm360(arc.from + arc.width / 2);
  const struck = strikers.filter((s) => s.struck > 0 && now - s.struck <= STRUCK_MS).sort((a, b) => b.struck - a.struck)[0];
  const one = struck ?? [...strikers].sort((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz))[0];
  return norm360(bearingOf(one.dx, one.dz));
}

/** 28a (pure): whether the fight guards instead of striking: the knob on, an enderman fought, in reach, its blow held. */
export function guardsHeldBlow(on: boolean, name: string | undefined, inReach: boolean, held: boolean): boolean {
  return on && name === "enderman" && inReach && held;
}

/** The angry endermen at hand that can strike the bot soon, and the one fought (always). */
export function strikersOf(bot: Bot, target: Entity, now = Date.now()): Striker[] {
  const me = bot.entity.position;
  const hits = recentHits(bot, STRUCK_MS, now);
  const out: Striker[] = [];
  for (const e of Object.values(bot.entities)) {
    if (e === bot.entity || e.name !== "enderman" || !e.position || isDead(bot, e)) continue;
    const mine = hits.filter((h) => h.id === e.id);
    if (e.id !== target.id && !angryForBody(bot, e) && mine.length === 0) continue;
    const dx = e.position.x - me.x;
    const dz = e.position.z - me.z;
    const dy = e.position.y - me.y;
    if (e.id !== target.id && (Math.hypot(dx, dz) > STRIKE_NEAR || dy < -2 || dy > 2.5)) continue;
    out.push({ id: e.id, dx, dz, struck: mine.reduce((t, h) => Math.max(t, h.t), 0) });
  }
  return out;
}

export interface HeldShieldReport {
  /** Fight ticks the guard held the shield up for a held blow. */
  ticks: number;
  /** Blows not tried, held (counted where the fight would have struck, at most one a cooldown). */
  blows: number;
  /** Spells of the guard (ticks apart by more than SPELL_GAP_MS begin a new one). */
  spells: number;
}

interface GuardState {
  report: HeldShieldReport;
  lastTick: number;
  lastBlow: number;
  said: Map<number, number>;
}
const STATES = new WeakMap<Bot, GuardState>();

function stateOf(bot: Bot): GuardState {
  let s = STATES.get(bot);
  if (!s) {
    s = { report: { ticks: 0, blows: 0, spells: 0 }, lastTick: 0, lastBlow: 0, said: new Map() };
    STATES.set(bot, s);
  }
  return s;
}

/** 28a: what the guard did on this bot (a test's and the record's). */
export function heldShieldReport(bot: Bot): HeldShieldReport {
  return { ...stateOf(bot).report };
}

/** 28a: the count begun anew (a test's rep). */
export function resetHeldShield(bot: Bot): void {
  STATES.delete(bot);
}

/** One tick's guard: who holds the blow, where the shield faces (a point to look at), the strikers faced. */
export interface HeldGuard {
  blocker: Blocker;
  face: Vec3;
  strikers: number[];
}

/**
 * 28a: the blow at `target` now, when the fight would strike it (in reach): held by nm1's crosshair, the guard (who holds it, the
 * point to look at with the shield up); else null, the fight as before. An enderman only, the knob on.
 */
export function heldGuard(bot: Bot, target: Entity, inReach: boolean, now = Date.now()): HeldGuard | null {
  if (!guardsHeldBlow(heldShieldKnobs.on, target.name, inReach, true)) return null;
  const blocker = blowHeldAt(bot, target);
  if (!blocker) return null;
  const strikers = strikersOf(bot, target, now);
  const me = bot.entity.position;
  const bearing = guardFacing(strikers, now) ?? bearingOf(target.position.x - me.x, target.position.z - me.z);
  const rad = (bearing * Math.PI) / 180;
  return { blocker, face: new Vec3(me.x + Math.sin(rad) * LOOK_OUT, me.y + LOOK_UP, me.z + Math.cos(rad) * LOOK_OUT), strikers: strikers.map((s) => s.id) };
}

/** 28a: a guard tick counted (`due`: the fight would have struck now), its spell's first said to the trace (trace only). */
export function noteGuard(bot: Bot, target: Entity, guard: HeldGuard, due: boolean, now = Date.now()): void {
  const s = stateOf(bot);
  s.report.ticks += 1;
  if (now - s.lastTick > SPELL_GAP_MS) s.report.spells += 1;
  s.lastTick = now;
  if (due && now - s.lastBlow >= BLOW_MS) {
    s.report.blows += 1;
    s.lastBlow = now;
  }
  if ((s.said.get(target.id) ?? 0) > now - SAY_MS) return;
  s.said.set(target.id, now);
  if (s.said.size > 64) s.said.delete(s.said.keys().next().value as number);
  const faced = guard.strikers.map((id) => `#${id}`).join(", ");
  (bot as unknown as { emit(event: string, data: unknown): void }).emit("neutral_swing", `a hit at enderman #${target.id} not tried: ${guard.blocker.name} #${guard.blocker.id} in the crosshair before it, no part of it free; the shield kept up toward ${faced || "it"}`);
}
