// Threats in the water (phase 4o2). A drowned holding a trident throws it from up to 10 blocks
// (the game's ranged goal: within 10 and in sight, every 2 s), and the trident keeps its speed in
// water. In the coordinator's review run 3 (an ocean r3, 717 to 737 s) the bot, unarmed after a
// death, was taken for the defender: "defend" swam at the drowned 8.4 to 9.5 blocks off to fight it
// with its fists, the air reflex cut that, and the tridents went on until it was dead. A player
// without a weapon, or at low health, gets out of its reach: away at the surface, where the air
// lasts, out of its 10 blocks and its sight.
//
// 6d, the owner's rule (2026-11-19): from drowned the bot always gets away, shield or not ("they are
// too strong and the agent is unagile in the water"). The death that showed it: the coordinator's r1
// on 5m2 (R284, 10.1 to 11.0 min), at night in the water in full iron with a shield: the defend
// reflex went at a drowned "from 15.9 blocks", health 20 to 6 in 11 s, only then swim_away (away
// from the drowned, away from the land 19 east), "impaled by Drowned". Now (drownedRule): in the
// water, any drowned near or one that hit it; on land, a drowned with a trident in the water that has
// it in its throw and sight at night (by day a drowned goes after a player in the water only) or that
// hit it from afar. The flight (fleeDrowned): to the nearest land, through or past them if that is the
// way (the owner's flee-first rule), then inland out of their throw and sight; at sea with no land in
// reach, away at the surface. On land a drowned that walks up is a zombie, the defend reflex's; none is
// gone after into the water (drownedOutOfBounds).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { throwIfAborted, type ActionContext } from "./context";
import type { EntityInfo } from "./observe";
import type { Attacker } from "./threats";
import { GUARDIAN_RANGE, inGuardianSight } from "./monument";
import { carriesShield, strike } from "./shield";
import { carriedBoat, ridingBoat } from "./boatDrop";
import { callsInFlight } from "./calls";
import { reactingOf } from "./reacting";
import { waterBridgeRule } from "./waterBridge";
import { careGearOf } from "./caution";
import { knownHostiles } from "./mobKnown";
import { fullKit } from "./plainCrowd";
import { deathOf, isDead, recentHits } from "./threats";
import { entityInReach } from "./vanilla";
import { equipUnlocked } from "./items";
import { landingOf, wayOutCells, type CellLookup as WayLookup } from "./walls";

/** Guardians: a beam at whoever is within their 16 and in sight, spikes for whoever hits them. */
const BEAMERS = new Set(["guardian", "elder_guardian"]);

/** The drowned's trident: thrown from this far at most. */
export const TRIDENT_RANGE = 10;

// ---- 19a: the trident drowned, by the owner's word of 2026-12-03 (docs/phases/19a.md) ---------------------------------
//
// z19f-s7 (the line e8efd24d, server 7, 13.3 min, "EvalBot was impaled by Drowned" at (12625, 63, 14124)): no armour, no
// shield, a stone sword; a goTo across a river 30 wide and 17 deep, the bot dropped off the west bank's cliff into it and
// swam at the surface. A drowned with a trident under it, 12 down and 12 across, threw at once: 20 to 15 at 12.88 min, to
// 10 at 12.91, to 6 at 12.98, each from 18.0, 17.6 and 15.7 blocks (eyes to feet). flee_drowned began only after the third,
// 6.6 s after the first: the reflexes read the hostiles within the flight's 16 (reflexes.ts FLEE_DISTANCE), and a thrower
// 18 off, hit or not, was in no list the drowned rule saw (TRIDENT_RANGE's 10 is where the game's ranged attack stops it,
// not its reach: it throws once in 2 s at whatever it sees and has for its target, the trident flies some 20 blocks, and a
// target taken in the water is kept on land by day while it is seen, the game's targeting rule). The flight swam to the
// cliff's foot and its inland cell was a pocket of cave air inside the cliff 9 off (inlandCell reads land, not the way to
// it): its walk ran 12 s along the beach in the drowned's sight, a 4th trident from 8.8 (6 to 1), a 5th, dead.
//
// The owner (translated): "A drowned with a trident should always be dodged at once. Without gear he dodges it as soon as
// he sees it, widely, going or swimming round it, not only after the third hit. With gear: measure whether the direct
// melee under water works." So, behind tridentDodgeKnobs:
//   reach: a trident drowned the reflexes know (seen, heard in sight, its hit: mobKnown.ts) within TRIDENT_REACH is read
//          by the water rules, as one within the flight's 16 (withTridentReach);
//   early: without the full kit (plainCrowd.ts fullKit), in the water: away from such a one at once, on a crossing too
//          (13f's gate is for the others); on land: from one in the water that sees the bot within TRIDENT_REACH at night,
//          or by day after its throw hit within THREW_LATELY_MS (it keeps the bot for its target while it sees it);
//   wide:  without the full kit, the flight's land half: out of the throwers' sight or TRIDENT_REACH off them and of the
//          water's edge, only to a cell a walk on land gets to (landReach: the walls.ts way-out search with the water shut);
//          none such, or still seen there, the walls (reflexes.ts bunker: the owner's flee first, walls where the ground
//          leaves no way out), out of its sight;
//   fight: with the full kit, swim at it and strike (the measurement the owner asked for: tridentFight19a.itest.ts).
// The plain drowned, the doors for air, the boats and the rest of 6d, 6i, 13f as they were.

/** 19a: the trident's real reach (z19f-s7's from 18.0, 14n's z14a-s1 from 22.8; tridentSight.ts TRIDENT_SIGHT). */
export const TRIDENT_REACH = 24;
/** 19a: a drowned whose trident hit the bot within this long has it for its target while it sees it (the game keeps a target 3 s unseen). */
export const THREW_LATELY_MS = 10_000;
/** 19a (`wide`): the land the flight swims to from a thrower lies within this of straight away from it (the cosine: 60 degrees). */
export const AWAY_CONE = 0.5;
/** 19a (`wide`): the walls where they close, at most this far by a walk (walls.ts planWalls). */
const WALLS_WITHIN = 6;
/** 19a: the switches (the server tests' line with them off). */
export const tridentDodgeKnobs: { reach: boolean; early: boolean; wide: boolean; fight: boolean } = { reach: true, early: true, wide: true, fight: false };

/** 19a: the server test's arm: the fix (true) or the line (false); `fight` is its own (tridentFight19a.itest.ts). */
export function setTridentDodgeArm(fix: boolean): void {
  tridentDodgeKnobs.reach = fix;
  tridentDodgeKnobs.early = fix;
  tridentDodgeKnobs.wide = fix;
}

/** 19a: the bot short of the full kit (an iron sword or better, KIT_ARMOUR, a shield): the owner's "without gear". */
export function withoutKit(bot: Bot): boolean {
  return !fullKit(careGearOf(bot));
}

/**
 * 19a (`reach`): the hostiles the tick read (within the flight's 16) and the trident drowned the reflexes know within
 * TRIDENT_REACH beyond them, nearest first. The knob off, `hostiles` as they are.
 */
export function withTridentReach(bot: Bot, hostiles: EntityInfo[]): EntityInfo[] {
  if (!tridentDodgeKnobs.reach || !bot.entity) return hostiles;
  const have = new Set(hostiles.map((e) => e.id));
  const far = knownHostiles(bot, TRIDENT_REACH, "drowned").filter((e) => !have.has(e.id) && throwsTridents(bot.entities[e.id]));
  return far.length > 0 ? [...hostiles, ...far].sort((a, b) => a.distance - b.distance) : hostiles;
}

/** Away until the thrower is this far off (its throw and a margin), or out of its sight. */
const SAFE_DISTANCE = 16;
/** Each leg of the swim away. */
const LEG = 14;
const LEGS = 4;

export interface WaterThreatReaction {
  name: string;
  why: string;
  timeoutMs: number;
  react: (ctx: ActionContext) => Promise<string>;
}

/** The bot is in water: its feet or its eyes. */
export function inWater(bot: Pick<Bot, "entity" | "blockAt">): boolean {
  const p = bot.entity.position;
  return holdsWater(bot.blockAt(p.floored())) || holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored()));
}

/** A drowned with a trident in its hand. */
export function throwsTridents(entity: Entity | undefined): boolean {
  if (!entity || entity.name !== "drowned") return false;
  const held = (entity as Entity & { heldItem?: { name?: string } | null }).heldItem ?? entity.equipment?.[0];
  return held?.name === "trident";
}

/**
 * The reaction for a threat in the water, or null (the other reflexes as before). In water, when the
 * bot has no weapon or is at its flee health: from a drowned with a trident within its throw and
 * then some, or from any hostile that hit it from beyond arm's length, it swims away. Armed and
 * above the flee health: null, so the defend reflex fights as before.
 */
export function waterThreat(bot: Bot, s: { hostiles: EntityInfo[]; hitBy?: Attacker | null; armed: boolean; fleeAt: number }): WaterThreatReaction | null {
  if (!bot.entity) return null;
  // 6d: on land too, a drowned's throw from the water (drownedRule).
  if (!inWater(bot)) return drownedReaction(bot, s.hostiles, s.hitBy ?? null);
  const near = s.hostiles.filter((e) => e.distance <= SAFE_DISTANCE);
  // A guardian's beam: got out of, armed or not, out of its 16 (its follow range) or its sight. Its
  // monument holds several, and its spikes hurt whoever hits it (4o2: an ocean r3 run died twice to them, once after its
  // defend killed one at 22.8 damage taken).
  const recentHit = s.hitBy && Date.now() - s.hitBy.t < 3000 ? s.hitBy : null;
  const guardian = s.hostiles.find((e) => {
    if (!BEAMERS.has(e.name)) return false;
    if (e.id === recentHit?.id) return true;
    const ent = bot.entities[e.id];
    return e.distance <= GUARDIAN_RANGE && !!ent?.position && inGuardianSight(bot, ent);
  });
  if (guardian) return { name: "swim_away", why: `${guardian.name} ${guardian.distance} blocks away${guardian.id === recentHit?.id ? ", hitting it" : ", in sight"}, in the water`, timeoutMs: 30000, react: (ctx) => swimAway(ctx, guardian.id, GUARDIAN_RANGE + 2) };
  // 6d: drowned by the owner's rule, before the old one (armed or not, shield or not).
  const fromDrowned = drownedReaction(bot, s.hostiles, s.hitBy ?? null);
  if (fromDrowned) return fromDrowned;
  const thrower = near.find((e) => throwsTridents(bot.entities[e.id]) && e.distance <= TRIDENT_RANGE + 4);
  // 5s: armed but with no shield, a drowned's trident in the water is no fight either (5p's r1
  // R168 at 3,695 s: a stone sword, health 13.5; the defend reflex swam at a thrower 9.2 off,
  // two throws of 4.5, then the swim away at health 9, two more, "impaled by Drowned"). Got away
  // from, to land if there is land near. With a shield the fight as before, the shield up at its throws.
  const unshielded = !!thrower && !carriesShield(bot);
  if (s.armed && bot.health > s.fleeAt && !unshielded) return null;
  const recent = s.hitBy && Date.now() - s.hitBy.t < 3000 ? s.hitBy : null;
  const hitter = recent ? near.find((e) => e.id === recent.id && e.distance > 3) : undefined;
  const from = thrower ?? hitter;
  if (!from) return null;
  const what = thrower ? `${from.name} with a trident ${from.distance} blocks away` : `hit by ${from.name} from ${from.distance} blocks`;
  const why = `${what}, in the water ${!s.armed ? "with no weapon" : bot.health > s.fleeAt && thrower === from ? "with no shield" : `at health ${Math.round(bot.health)}/20`}`;
  return { name: "swim_away", why, timeoutMs: 30000, react: (ctx) => swimAway(ctx, from.id) };
}

/** A point on the water's surface `distance` out from the bot in the direction (dx, dz), with open air over the way there; null if not. */
export function surfaceAway(bot: Pick<Bot, "entity" | "blockAt">, dx: number, dz: number, distance: number): Vec3Like | null {
  const p = bot.entity.position;
  const top = surfaceY(bot, p.x, p.z, p.y);
  if (top === null) return null;
  // The way at the surface: water at its top and air over it all along (no ceiling, no land in it).
  for (let k = 1; k <= distance; k++) {
    const x = p.x + dx * k;
    const z = p.z + dz * k;
    const water = bot.blockAt(new Vec3(Math.floor(x), top, Math.floor(z)));
    const over = bot.blockAt(new Vec3(Math.floor(x), top + 1, Math.floor(z)));
    if (!water || !holdsWater(water) || !over || over.boundingBox !== "empty" || holdsWater(over)) return null;
  }
  return { x: Math.floor(p.x + dx * distance) + 0.5, y: top, z: Math.floor(p.z + dz * distance) + 0.5 };
}

/**
 * 5s: land away from `from`: along the most-away directions first, over open water at the surface
 * (water at the bot's top level with air over it), the first column within `within` where the bot
 * can stand out of the water (a floor at the surface's level, or one up or down, with two free cells
 * over it), and up to 3 further on along the same line while it stays land. Null when none.
 */
export function landAway(bot: Pick<Bot, "entity" | "blockAt">, from: Vec3Like, within = 24): Vec3Like | null {
  const p = bot.entity.position;
  const top = surfaceY(bot, p.x, p.z, p.y);
  if (top === null) return null;
  const at = (x: number, y: number, z: number): Block | null => bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
  const standAt = (x: number, z: number): number | null => {
    for (const y of [top + 1, top + 2, top]) {
      const floor = at(x, y - 1, z);
      const feet = at(x, y, z);
      const head = at(x, y + 1, z);
      if (!floor || !feet || !head) continue;
      if (floor.boundingBox !== "block" || holdsWater(floor) || floor.name === "magma_block") continue;
      if (feet.boundingBox !== "empty" || holdsWater(feet) || head.boundingBox !== "empty" || holdsWater(head) || /lava|fire/.test(feet.name)) continue;
      return y;
    }
    return null;
  };
  for (const [dx, dz] of awayDirections(p, from)) {
    for (let k = 1; k <= within; k++) {
      const x = p.x + dx * k;
      const z = p.z + dz * k;
      const y = standAt(x, z);
      if (y !== null) {
        // A little further in, while it stays land: the shore's first cell is within a drowned's reach.
        let best = { x: Math.floor(x) + 0.5, y, z: Math.floor(z) + 0.5 };
        for (let m = 1; m <= 3; m++) {
          const y2 = standAt(x + dx * m, z + dz * m);
          if (y2 === null || Math.abs(y2 - best.y) > 1) break;
          best = { x: Math.floor(x + dx * m) + 0.5, y: y2, z: Math.floor(z + dz * m) + 0.5 };
        }
        return best;
      }
      const water = at(x, top, z);
      const over = at(x, top + 1, z);
      if (!water || !holdsWater(water) || !over || over.boundingBox !== "empty" || holdsWater(over)) break;
    }
  }
  return null;
}

/**
 * The top water cell of the bot's column (open air over it), or null under a ceiling. From the feet
 * up: floating at the surface the eyes are a cell or more over the top water (4o2: a run's swim away
 * took the air over the sea for its surface and found "no open water" twice).
 */
export function surfaceY(bot: Pick<Bot, "entity" | "blockAt">, x: number, z: number, feetY: number): number | null {
  const at = (y: number): Block | null => bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
  let y = Math.floor(feetY);
  // Just over the water (a jump at the surface): the cell under the feet.
  if (!holdsWater(at(y)) && holdsWater(at(y - 1))) y -= 1;
  if (!holdsWater(at(y))) return null;
  for (let k = 0; k < 40 && holdsWater(at(y + 1)); k++) y++;
  const over = at(y + 1);
  return over && over.boundingBox === "empty" ? y : null;
}

/** The ways away from a thrower at `from`: the 8 directions, the most directly away first, only those more away than toward. */
export function awayDirections(here: Vec3Like, from: Vec3Like): Array<[number, number]> {
  const ax = here.x - from.x;
  const az = here.z - from.z;
  const n = Math.hypot(ax, az) || 1;
  const dirs: Array<[number, number]> = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    dirs.push([Math.cos(a), Math.sin(a)]);
  }
  return dirs.filter(([dx, dz]) => (dx * ax + dz * az) / n > 0.2).sort((a, b) => b[0] * ax + b[1] * az - (a[0] * ax + a[1] * az));
}

/**
 * Away from the thrower at the surface, in legs, until it is SAFE_DISTANCE off or out of sight (or
 * gone). The swim's own plan with its air (the air reflex still comes first); no way under a ceiling.
 */
export async function swimAway(ctx: ActionContext, threatId: number, safeDistance = SAFE_DISTANCE): Promise<string> {
  const { bot } = ctx;
  const { goUnderWater } = await import("./swim");
  const start = bot.entity.position.clone();
  const threat = (): Entity | undefined => {
    const e = bot.entities[threatId];
    return e && e.isValid !== false ? e : undefined;
  };
  const safe = (): boolean => {
    const e = threat();
    if (!e) return true;
    if (e.position.distanceTo(bot.entity.position) >= safeDistance) return true;
    const eye = bot.entity.position.offset(0, 1.62, 0);
    const from = e.position.offset(0, (e.height ?? 1.95) * 0.85, 0);
    const d = from.distanceTo(eye);
    return d > 0.5 && !!bot.world.raycast(from, eye.minus(from).normalize(), d);
  };
  // 5s: to land first, when there is land near on the way away (out of the water a drowned throws
  // and swims no more; on land the defend reflex and the shield have the bot standing).
  const first = threat();
  const land = first && !safe() ? landAway(bot, first.position) : null;
  if (land) {
    const { goTo } = await import("./nav");
    try {
      await goTo(ctx, land, { range: 1, timeoutMs: 15000 });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
    if (!inWater(bot)) {
      const e = threat();
      const off = e ? Math.round(e.position.distanceTo(bot.entity.position)) : null;
      return `swam to land at (${Math.floor(land.x)}, ${land.y}, ${Math.floor(land.z)}), ${Math.round(bot.entity.position.distanceTo(start))} blocks away${off === null ? "; it is gone" : `; it is ${off} off`}`;
    }
  }
  let legs = 0;
  for (; legs < LEGS && !safe(); legs++) {
    throwIfAborted(ctx);
    const e = threat();
    if (!e) break;
    let target: Vec3Like | null = null;
    // The longest leg there is room for, most directly away first (a shore or a roof ends some).
    for (const leg of [LEG, 8, 5]) {
      for (const [dx, dz] of awayDirections(bot.entity.position, e.position)) {
        target = surfaceAway(bot, dx, dz, leg);
        if (target) break;
      }
      if (target) break;
    }
    if (!target) return `no open water away from it at the surface (${legs} legs swum)`;
    try {
      // 6i: no full breath before each leg (up to 5 s at the surface each time, the drowned following
      // gaining on every one: z1b A at 52.2 min); the air reflex takes the bot up when it must.
      await goUnderWater(ctx, target, { range: 2, way: "swim", noBreathFirst: true });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      return `the swim away stopped: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  const e = threat();
  const off = e ? Math.round(e.position.distanceTo(bot.entity.position)) : null;
  const moved = Math.round(bot.entity.position.distanceTo(start));
  return safe() ? `swam ${moved} blocks away${off === null ? "; it is gone" : `; it is ${off} off${off < safeDistance ? ", out of its sight" : ""}`}` : `swam ${moved} blocks away; it is still ${off} off and in sight`;
}

// ---- 6d: the drowned, by the owner's rule -----------------------------------------------------------

/** In the water, any drowned this near is got away from (they swim at the bot, the bot is unagile there). */
export const DROWNED_NEAR_IN_WATER = 12;
/** In the water, a drowned with a trident this near (its throw and a margin). */
export const THROWER_NEAR_IN_WATER = TRIDENT_RANGE + 4;
/** On land, a thrower in the water this near with the bot in its sight is got away from. */
export const THROWER_NEAR_ON_LAND = TRIDENT_RANGE + 1;
/** The flight ends this far from every thrower, or out of its sight. */
export const OUT_OF_THROW = TRIDENT_RANGE + 3;
/** A hit by a drowned within this long counts. */
const HIT_MS = 3000;
/** Land is looked for this far (the r1 death's land was 19 off). */
const LAND_WITHIN = 28;
/** 6i: at sea with no land within LAND_WITHIN, land is looked for this far. */
const FAR_LAND_WITHIN = 64;
/** After a flight that found no way, none again for this long (it would start every half second). */
const AGAIN_MS = 5000;

export interface DrownedView {
  id: number;
  distance: number;
  trident: boolean;
  /** The drowned's feet or eyes in water. */
  inWater: boolean;
  /** A clear line from its eyes to the bot's. */
  seesBot: boolean;
  /** 13f: coming at the bot (drownedClosing: its own way toward the bot over the last CLOSING_MS). */
  closing?: boolean;
}

/**
 * 13f, the owner's word (2026-11-29, translated: "the crossing comes first"): while the bot crosses water on a
 * walk (crossingWalk), the flight from drowned starts only for a drowned within CROSSING_DROWNED_NEAR, one coming at the
 * bot (closing), or one that hit it; drowned further off are swum round (waterBridge.ts drownedSwimCost) and the crossing
 * goes on. In the drowned-in-a-river drill every swim met the flight at 11.7 to 15.9 blocks (in sight within 24, the rule
 * of 6i) and got across 1 of 3 in 60 s, where the line's bridge got over in 6 to 9 s.
 */
export const CROSSING_DROWNED_NEAR = 8;
/** A drowned's own way toward the bot over this long is looked at (its positions as the client hears them). */
export const CLOSING_MS = 2000;
/** It comes at the bot when that way toward the bot is this long or more (1 block a second: a wanderer's is less). */
export const CLOSING_BY = 2;
/** And it is this near. */
export const CLOSING_WITHIN = 16;

/**
 * 13f: whether a drowned comes at the bot (pure): its own displacement from `then` to `now` along the line from it to the
 * bot is CLOSING_BY or more, and it is within CLOSING_WITHIN. Its own way only, so that the bot's swim toward a drowned
 * that keeps its place is no "coming"; a mob's target is in no packet the client gets, so its path is what is read.
 */
export function drownedClosing(then: Vec3Like, now: Vec3Like, bot: Vec3Like): boolean {
  const tx = bot.x - now.x;
  const ty = bot.y - now.y;
  const tz = bot.z - now.z;
  const d = Math.hypot(tx, ty, tz);
  if (d > CLOSING_WITHIN) return false;
  if (d < 1e-6) return true;
  const along = ((now.x - then.x) * tx + (now.y - then.y) * ty + (now.z - then.z) * tz) / d;
  return along >= CLOSING_BY;
}

const tracks = new WeakMap<Bot, Map<number, Array<{ t: number; p: Vec3 }>>>();

/** 13f: the drowned's positions kept for CLOSING_MS, and each view's `closing` set from them (once they span 3/4 of it). */
export function trackDrowned(bot: Bot, views: DrownedView[], now = Date.now()): void {
  let byId = tracks.get(bot);
  if (!byId) tracks.set(bot, (byId = new Map()));
  const here = bot.entity.position;
  const seen = new Set<number>();
  for (const v of views) {
    const ent = bot.entities[v.id];
    if (!ent?.position) continue;
    seen.add(v.id);
    const list = byId.get(v.id) ?? [];
    list.push({ t: now, p: ent.position.clone() });
    while (list.length > 1 && now - list[1].t >= CLOSING_MS) list.shift();
    byId.set(v.id, list);
    const then = list[0];
    v.closing = now - then.t >= CLOSING_MS * 0.75 && drownedClosing(then.p, ent.position, here);
  }
  for (const id of [...byId.keys()]) if (!seen.has(id)) byId.delete(id);
}

/** 13f: the program's calls that walk the bot somewhere, across water on the way (a crossing). */
export const CROSSING_CALLS: ReadonlySet<string> = new Set(["goTo", "collect", "mine", "gatherFood", "findStronghold"]);
/** 13f: and the ones that go at a mob: never a crossing (shoreDrowned13a's mc.attack on a drowned in the water: the walk to it took the flight's 12 to 8 and the bot died at 2.2). */
export const FIGHT_CALLS: ReadonlySet<string> = new Set(["attack", "shoot", "smashCrystal", "pearlHunt"]);

/**
 * 13f: a crossing walk now: in the overworld with the water rule on (waterBridge.ts), no reaction (the flight's own walks
 * and every other reflex's are none), a program's walk under way: one of CROSSING_CALLS in flight and none of FIGHT_CALLS,
 * with the pathfinder's goal set, or its goTo (whose own swim and boat set none).
 */
export function crossingWalk(bot: Bot): boolean {
  if (String(bot.game?.dimension ?? "").replace(/^minecraft:/, "") !== "overworld") return false;
  if (!waterBridgeRule(bot)?.on || reactingOf(bot) !== null) return false;
  const calls = callsInFlight(bot);
  if (calls.some((c) => FIGHT_CALLS.has(c)) || !calls.some((c) => CROSSING_CALLS.has(c))) return false;
  return calls.includes("goTo") || !!(bot.pathfinder as { goal?: unknown } | undefined)?.goal;
}

/**
 * Whether to get away from drowned now (pure): `null`, or why and from which. In the water: a drowned
 * within DROWNED_NEAR_IN_WATER, a thrower within THROWER_NEAR_IN_WATER, or one that hit it lately. On
 * land: a thrower in the water within THROWER_NEAR_ON_LAND that sees the bot, at night (by day a
 * drowned goes after a player in the water only: the game's rule for its target), or a drowned that hit it from
 * beyond arm's length (a throw). A drowned on land that walks up is no reason: fought as a zombie.
 */
export function drownedRule(state: { botInWater: boolean; night: boolean; drowned: DrownedView[]; hitBy: { id: number; name: string; t: number } | null; now: number; crossing?: boolean; noKit?: boolean; threwLately?: readonly number[] }): { why: string; from: number[] } | null {
  const hit = state.hitBy && state.hitBy.name === "drowned" && state.now - state.hitBy.t < HIT_MS ? state.drowned.find((d) => d.id === state.hitBy!.id) : undefined;
  // 19a (`early`), the owner's word: without the full kit a trident drowned known within TRIDENT_REACH is dodged at once.
  const early = tridentDodgeKnobs.early && state.noKit === true;
  const dodged = (d: DrownedView): boolean => early && d.trident && d.distance <= TRIDENT_REACH;
  if (state.botInWater) {
    // 6i, the owner's word (2026-11-20): "against drowned it should always swim away as soon as it sees one":
    // in the water any drowned in sight (within the 24 they are read to), besides one near or one that hit.
    // 13f, the owner's word (2026-11-29): on a crossing walk only one near (CROSSING_DROWNED_NEAR), one coming at the bot, or
    // one that hit; the rest are swum round and the crossing goes on.
    // 19a: on a crossing too, a trident drowned with no full kit (z19f-s7: its first three throws struck on a crossing).
    const before = (d: DrownedView): boolean => (state.crossing ? d.distance <= CROSSING_DROWNED_NEAR || d.closing === true || d.id === hit?.id : d.distance <= DROWNED_NEAR_IN_WATER || (d.trident && d.distance <= THROWER_NEAR_IN_WATER) || d.seesBot || d.id === hit?.id);
    const near = state.drowned.filter((d) => before(d) || dodged(d));
    if (near.length === 0) return null;
    const first = near[0];
    const what = near.length > 1 ? `${near.length} drowned (${near.filter((d) => d.trident).length} with a trident), nearest ${first.distance} blocks away` : `drowned${first.trident ? " with a trident" : ""} ${first.distance} blocks away`;
    const seen = !state.crossing && first.distance > THROWER_NEAR_IN_WATER && first.seesBot ? ", in sight" : "";
    const coming = state.crossing && first.closing && first.distance > CROSSING_DROWNED_NEAR ? ", coming at the bot" : "";
    const kit = near.some((d) => !before(d)) ? ", no full kit" : "";
    return { why: `${what}${seen}${coming}${hit ? ", hit by one" : ""}${kit}, in the water${state.crossing ? " (on a crossing)" : ""}`, from: near.map((d) => d.id) };
  }
  if (hit && hit.distance > 3) return { why: `hit by a drowned${hit.trident ? "'s trident" : ""} from ${hit.distance} blocks, on land`, from: [hit.id] };
  // 19a (`early`): on land with no full kit, a trident drowned in the water that sees the bot within TRIDENT_REACH: at night
  // (it goes after a player on land then), or by day once its throw hit within THREW_LATELY_MS (z19f-s7: the target taken in
  // the water kept on land, the 4th and 5th tridents on the beach).
  if (early) {
    const after = state.drowned.filter((d) => dodged(d) && d.inWater && d.seesBot && (state.night || (state.threwLately ?? []).includes(d.id)));
    if (after.length > 0) return { why: `${after.length > 1 ? `${after.length} drowned with tridents, nearest` : "a drowned with a trident"} ${after[0].distance} blocks away in the water, the bot on land in its sight ${state.night ? "at night" : "after its throw hit"}, no full kit`, from: after.map((d) => d.id) };
  }
  // 6i: a thrower that has come up onto the land is no reason for the flight by itself: tried (z1b B at
  // 116.9 min, one on the beach 3.5 off and 2 up), the flight took the bot out of its hole, the cover the
  // thrower did not throw into, and the drowned followed it over the open beach throwing until it was
  // dead (the round's server test, 1 of 1 dead; on the line 2 of 2 unhurt in the hole). A hit by one
  // from beyond arm's length still is (above).
  const throwers = state.drowned.filter((d) => d.trident && d.inWater && d.seesBot && d.distance <= THROWER_NEAR_ON_LAND);
  if (throwers.length > 0 && state.night) return { why: `${throwers.length > 1 ? `${throwers.length} drowned with tridents, nearest` : "a drowned with a trident"} ${throwers[0].distance} blocks away in the water, the bot on land in its throw at night`, from: throwers.map((d) => d.id) };
  return null;
}

const lastNoWay = new WeakMap<Bot, number>();

/** Night for a drowned: not day, or raining (it goes after a player on land then). */
export function drownedNight(bot: Pick<Bot, "time"> & { isRaining?: boolean }): boolean {
  return !bot.time?.isDay || Boolean(bot.isRaining);
}

/** The drowned about the bot as the rule reads them, nearest first. */
export function drownedAbout(bot: Bot, hostiles: EntityInfo[]): DrownedView[] {
  const eye = bot.entity.position.offset(0, 1.62, 0);
  return hostiles
    .filter((e) => e.name === "drowned" && e.distance <= 24)
    .map((e) => {
      const ent = bot.entities[e.id];
      const at = ent?.position ?? new Vec3(e.position.x, e.position.y, e.position.z);
      const from = at.offset(0, ((ent?.height as number | undefined) ?? 1.95) * 0.85, 0);
      const d = from.distanceTo(eye);
      const seesBot = d > 0.5 && !bot.world?.raycast?.(from, eye.minus(from).normalize(), d);
      return { id: e.id, distance: e.distance, trident: throwsTridents(ent), inWater: ent ? inWater({ entity: ent, blockAt: (p: Vec3) => bot.blockAt(p) } as never) : false, seesBot: Boolean(seesBot) };
    })
    .sort((a, b) => a.distance - b.distance);
}

/** 19a (`fight`): the fight lasts this long at most. */
const FIGHT_MS = 30_000;
/** 19a (`fight`): from this health up only (the flight under it). */
const FIGHT_FROM_HEALTH = 10;

/**
 * 19a (`fight`): the trident drowned swum at under water and struck as a zombie is (combat.ts attack: its chase in the
 * water swims at it, sprinting, and strikes in reach; the shield by its kind between the blows).
 */
async function fightThrower(ctx: ActionContext, id: number): Promise<string> {
  const { attack } = await import("./combat");
  try {
    const r = await attack(ctx, id, { heal: false, timeoutMs: FIGHT_MS });
    return `swam at the drowned with a trident and ${r.alreadyDead ? "found it dead" : `killed it`}`;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `the fight with the drowned with a trident stopped: ${error instanceof Error ? error.message.slice(0, 140) : String(error)}`;
  }
}

/** The flight from drowned now (the owner's rule), or null. */
export function drownedReaction(bot: Bot, hostiles: EntityInfo[], hitBy: Attacker | null): WaterThreatReaction | null {
  if (Date.now() < (lastNoWay.get(bot) ?? 0)) return null;
  // 7m: in a boat on the water the ride is the way from them (boatWater.ts): no flight that would leave the boat.
  if (ridingBoat(bot)) return null;
  const drowned = drownedAbout(bot, hostiles);
  trackDrowned(bot, drowned);
  if (drowned.length === 0) return null;
  const now = Date.now();
  const noKit = withoutKit(bot);
  // 19a (`fight`, the owner's "with gear: measure whether the direct melee under water works"): with the full kit, in the
  // water, one trident drowned in the water within TRIDENT_REACH and no other drowned near: swum at and struck.
  const thrower = tridentDodgeKnobs.fight && !noKit && bot.health > FIGHT_FROM_HEALTH && inWater(bot) ? drowned.find((d) => d.trident && d.inWater) : undefined;
  if (thrower && !drowned.some((d) => d.id !== thrower.id && d.distance <= DROWNED_NEAR_IN_WATER)) {
    return { name: "fight_drowned", why: `drowned with a trident ${thrower.distance} blocks away in the water, the full kit: swum at and struck`, timeoutMs: FIGHT_MS + 5000, react: (ctx) => fightThrower(ctx, thrower.id) };
  }
  const threwLately = recentHits(bot, THREW_LATELY_MS, now).filter((h) => h.name === "drowned").map((h) => h.id);
  const rule = drownedRule({ botInWater: inWater(bot), night: drownedNight(bot), drowned, hitBy, now, crossing: crossingWalk(bot), noKit, threwLately });
  if (!rule) return null;
  // 19a (`wide`): with no full kit and a thrower about, the flight may end in the walls and their hold (bunker's 40 s).
  const walls = tridentDodgeKnobs.wide && noKit && drowned.some((d) => d.trident);
  // 7m: a flight by boat sets it, rows, gets out and takes it back (up to 64 blocks of rowing at 8 a second).
  return { name: "flee_drowned", why: rule.why, timeoutMs: walls ? 90000 : carriedBoat(bot) ? 45000 : 30000, react: (ctx) => fleeDrowned(ctx) };
}

/**
 * 6i: with a drowned within 20, a flight's leg toward water is no way while another leads over land (z1b
 * at 229.4 min: the old flee at health 6 ran from one on the shore along it into the sea, where the
 * drowned caught it). Water at the leg's end or a third or two thirds along it, near the feet's height.
 */
export function legIntoDrownedWater(bot: Bot, to: { x: number; z: number }): boolean {
  if (!drownedWithin(bot, 20)) return false;
  const here = bot.entity.position;
  const feetY = Math.floor(here.y);
  const wetAt = (x: number, z: number): boolean => {
    for (let dy = 1; dy >= -2; dy--) {
      const b = bot.blockAt(new Vec3(Math.floor(x), feetY + dy, Math.floor(z)));
      if (!b) return false;
      if (holdsWater(b)) return true;
      if (b.boundingBox === "block") return false;
    }
    return false;
  };
  return [1 / 3, 2 / 3, 1].some((f) => wetAt(here.x + (to.x + 0.5 - here.x) * f, here.z + (to.z + 0.5 - here.z) * f));
}

/** 6i: a drowned within `within` of the bot. */
export function drownedWithin(bot: Bot, within: number): boolean {
  if (!bot.entity) return false;
  const here = bot.entity.position;
  return Object.values(bot.entities).some((e) => e.name === "drowned" && e.position && e.isValid !== false && e.position.distanceTo(here) <= within);
}

/**
 * A drowned the defend reflex does not go after (6d): any while the bot is in the water, and one in
 * the water while the bot is on land (no chase into the water; on land one that walks up is fought).
 */
export function drownedOutOfBounds(bot: Bot, entity: Entity | undefined): boolean {
  if (!entity || entity.name !== "drowned" || !bot.entity) return false;
  if (inWater(bot)) return true;
  return inWater({ entity, blockAt: (p: Vec3) => bot.blockAt(p) } as never);
}

type CellLookup = (p: Vec3) => Block | null;

const offsetCache = new Map<number, Array<[number, number, number]>>();

/** The columns within `within` of a cell, nearest first: [dx, dz, distance]. */
function offsetsByDistance(within: number): Array<[number, number, number]> {
  let out = offsetCache.get(within);
  if (!out) {
    out = [];
    for (let dx = -within; dx <= within; dx++) for (let dz = -within; dz <= within; dz++) {
      const d = Math.hypot(dx, dz);
      if (d <= within) out.push([dx, dz, d]);
    }
    out.sort((a, b) => a[2] - b[2]);
    offsetCache.set(within, out);
  }
  return out;
}

/**
 * Where the bot can stand on land in a column near height `top` (the water's top cell): the feet's y, or
 * null. 6i: `fromWater` only where it climbs out of the water onto (a floor at most a block over the
 * water's surface): 6f a1's bot drowned beside its own bridge, two over the water, the land it was given.
 */
export function standOnLand(at: CellLookup, x: number, z: number, top: number, fromWater = false): number | null {
  for (const y of fromWater ? [top + 1, top + 2, top] : [top + 1, top + 2, top, top + 3]) {
    const floor = at(new Vec3(Math.floor(x), y - 1, Math.floor(z)));
    const feet = at(new Vec3(Math.floor(x), y, Math.floor(z)));
    const head = at(new Vec3(Math.floor(x), y + 1, Math.floor(z)));
    if (!floor || !feet || !head) continue;
    if (floor.boundingBox !== "block" || holdsWater(floor) || floor.name === "magma_block" || /lava|fire/.test(floor.name)) continue;
    if (feet.boundingBox !== "empty" || holdsWater(feet) || head.boundingBox !== "empty" || holdsWater(head) || /lava|fire/.test(feet.name)) continue;
    return y;
  }
  return null;
}

export interface LandPick {
  /** The feet's cell on land, and a cell or two further in. */
  at: Vec3Like;
  distance: number;
  /** Drowned within 2.5 of the straight way there. */
  past: number;
  /** 7m: a bank two over the water's top, got onto by a carried block set as a step (swim.ts stepToPlace). */
  step?: boolean;
  /**
   * 10q: with `step`, the water at the bank's foot: the last open water at the surface on the way before it (the bot's
   * own cell when the bank is beside it). The swim goes there; its stand two over the water no swim reaches.
   * 13a: so too for a bank one over the water's top (the stand at top + 2): the swim's plan gets onto none (it climbs out
   * only onto land level with the water); the way out (swim.ts outOfWater) does, from the water at its foot.
   */
  water?: Vec3Like;
}

/** 7m: what a bank two high costs over one the bot climbs out onto (the step's swim to its spot and the click). */
const STEP_COST = 3;

/**
 * 10q: the column is a bank a step is set against (swim.ts stepToPlace's "two"): solid, not water, at the water's top and one
 * over it. Not a lip that hangs over the water (z10k-s5: dirt and grass from a cliff at (19423, 63 to 64, -18688), the water
 * under it at the top): its top reads as land two over the water's top, but there is no face at the water's top to set a step
 * against, and from under it no way up onto it.
 */
export function stepBank(at: CellLookup, x: number, z: number, top: number): boolean {
  return [top, top + 1].every((y) => {
    const b = at(new Vec3(Math.floor(x), y, Math.floor(z)));
    return !!b && b.boundingBox === "block" && !holdsWater(b);
  });
}

/** 7m: a side of the column at the water's top is water with open air two over it (the step is set from there). */
function waterBeside(at: CellLookup, x: number, z: number, top: number): boolean {
  return SIDES.some((s) => {
    const w = at(new Vec3(Math.floor(x) + s.x, top, Math.floor(z) + s.z));
    const over = at(new Vec3(Math.floor(x) + s.x, top + 1, Math.floor(z) + s.z));
    return holdsWater(w) && !!over && over.boundingBox === "empty" && !holdsWater(over);
  });
}

/**
 * The nearest land from the water (6d): every column within `within` of the bot where it can stand
 * out of the water a block or so over the water's top, reached along a straight line over water at
 * the surface (no wall between), its cost the distance and 3 for each drowned within 2.5 of the way
 * (through or past them if that is the way: the owner's flee-first rule), then up to 2 further in
 * while it stays land. Null when there is none.
 */
export function landNear(at: CellLookup, from: Vec3Like, top: number, drowned: Vec3Like[], within = LAND_WITHIN, options: { step?: boolean; away?: Vec3Like } = {}): LandPick | null {
  let best: (LandPick & { cost: number }) | null = null;
  const cx = Math.floor(from.x);
  const cz = Math.floor(from.z);
  // 19a (`wide`): with `away` (a thrower), only land within AWAY_CONE of straight away from it (the nearest of that).
  const away = options.away;
  const ax = away ? from.x - away.x : 0;
  const az = away ? from.z - away.z : 0;
  const an = Math.hypot(ax, az);
  for (const [dx, dz, d] of offsetsByDistance(within)) {
    {
      if (d < 1) continue;
      // Nearest first: nothing further can cost less than the best found.
      if (best && d >= best.cost) break;
      const x = cx + dx;
      const z = cz + dz;
      if (away && an > 0.5 && ((x + 0.5 - from.x) * ax + (z + 0.5 - from.z) * az) / (Math.hypot(x + 0.5 - from.x, z + 0.5 - from.z) * an) < AWAY_CONE) continue;
      let y = standOnLand(at, x, z, top, true);
      let step = false;
      // 7m: a bank two over the water's top with a carried block to set as a step against it.
      // 10q: a bank with a face at the water's top (stepBank), not a lip over the water.
      if (y === null && options.step && standOnLand(at, x, z, top) === top + 3 && stepBank(at, x, z, top) && waterBeside(at, x, z, top)) {
        y = top + 3;
        step = true;
      }
      if (y === null) continue;
      // The way there: water at the top (or the land itself at the end) with no wall over the water's top.
      // 7m: land on the way only where the bot gets up onto it: from the water a block over the surface (two
      // with a step), on from there a block up or down at most (z1t-s3: the way to a low cell of an iceberg
      // led over its part two high, and every swim there stopped against it).
      const steps = Math.ceil(d * 2);
      let clear = true;
      let lastLand: number | null = null;
      // 10q: the last open water on the way before the first land (the step's water).
      let foot: Vec3Like = { x: cx + 0.5, y: top, z: cz + 0.5 };
      let landSeen = false;
      for (let k = 1; k < steps && clear; k++) {
        const qx = from.x + ((x + 0.5 - from.x) * k) / steps;
        const qz = from.z + ((z + 0.5 - from.z) * k) / steps;
        const w = at(new Vec3(Math.floor(qx), top, Math.floor(qz)));
        const over = at(new Vec3(Math.floor(qx), top + 1, Math.floor(qz)));
        // 10q: water at the top with open air over it is swum through at the surface, a lip over it two up or not (its top
        // read as land three over the water's top: z10k-s5's bot under one read its own column so, and found no land; with
        // a block for a step it took the lip for a bank).
        const openWater = !!w && holdsWater(w) && !!over && over.boundingBox === "empty" && !holdsWater(over);
        const landY = openWater ? null : standOnLand(at, qx, qz, top);
        if (landY !== null) {
          const ontoIt = lastLand === null ? landY <= top + 2 || (options.step === true && landY === top + 3 && stepBank(at, qx, qz, top)) : Math.abs(landY - lastLand) <= 1;
          if (!ontoIt) clear = false;
          if (lastLand === null && landY === top + 3) step = true;
          lastLand = landY;
          landSeen = true;
          continue;
        }
        lastLand = null;
        if (!w || !holdsWater(w) || !over || over.boundingBox !== "empty") clear = false;
        else if (!landSeen) foot = { x: Math.floor(qx) + 0.5, y: top, z: Math.floor(qz) + 0.5 };
      }
      if (clear && lastLand !== null && Math.abs(y - lastLand) > 1) clear = false;
      if (!clear) continue;
      const tx = x + 0.5;
      const tz = z + 0.5;
      const len = Math.hypot(tx - from.x, tz - from.z) || 1;
      let past = 0;
      for (const m of drowned) {
        const t = Math.max(0, Math.min(1, ((m.x - from.x) * (tx - from.x) + (m.z - from.z) * (tz - from.z)) / (len * len)));
        if (Math.hypot(m.x - (from.x + (tx - from.x) * t), m.z - (from.z + (tz - from.z) * t)) <= 2.5) past++;
      }
      const cost = d + 3 * past + (step ? STEP_COST : 0);
      // 13a: the foot also for a bank one over the water's top (no swim gets onto its stand).
      if (!best || cost < best.cost) best = { at: { x: tx, y, z: tz }, distance: Math.round(d * 10) / 10, past, cost, ...(step ? { step } : {}), ...(step || y > top + 1 ? { water: foot } : {}) };
    }
  }
  if (!best) return null;
  // A little further in while it stays land (the shore's first cell is within a drowned's reach).
  const ux = (best.at.x - from.x) / (Math.hypot(best.at.x - from.x, best.at.z - from.z) || 1);
  const uz = (best.at.z - from.z) / (Math.hypot(best.at.x - from.x, best.at.z - from.z) || 1);
  let at2 = best.at;
  for (let m = 1; m <= 2; m++) {
    const y2 = standOnLand(at, best.at.x + ux * m, best.at.z + uz * m, top);
    if (y2 === null || Math.abs(y2 - at2.y) > 1) break;
    at2 = { x: Math.floor(best.at.x + ux * m) + 0.5, y: y2, z: Math.floor(best.at.z + uz * m) + 0.5 };
  }
  return { at: at2, distance: best.distance, past: best.past, ...(best.step ? { step: true } : {}), ...(best.water ? { water: best.water } : {}) };
}

/**
 * The water's edge near a cell (6d): the top water cells (air over them) within `within`, a little
 * under to a little over the cell's height, with a side that is not water (the shore, a wall): where
 * a drowned comes to throw from. Each as the point its eyes would be at there.
 */
export function waterEdge(at: CellLookup, from: Vec3Like, within = 16): Vec3Like[] {
  const out: Vec3Like[] = [];
  const fx = Math.floor(from.x);
  const fy = Math.floor(from.y);
  const fz = Math.floor(from.z);
  for (const [dx, dz] of offsetsByDistance(within)) {
    for (let dy = -4; dy <= 1; dy++) {
      const c = new Vec3(fx + dx, fy + dy, fz + dz);
      if (!holdsWater(at(c)) || holdsWater(at(c.offset(0, 1, 0)))) continue;
      const over = at(c.offset(0, 1, 0));
      if (!over || over.boundingBox !== "empty") continue;
      if (SIDES.some((s) => !holdsWater(at(c.plus(s))))) out.push({ x: c.x + 0.5, y: c.y + 1.2, z: c.z + 0.5 });
      break;
    }
  }
  return out;
}

const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/**
 * Where to stand on land out of the throwers' reach (6d): a cell within `within` of the bot, on land
 * (no water at it or under it), OUT_OF_THROW or more from every thrower or out of its sight, and two
 * or more from the water's edge; with the edge given (waterEdge), also out of the sight of every
 * point of it within OUT_OF_THROW (the drowned come to the edge to throw: the server test's first
 * flights stood 13 from where the thrower was, and were hit from the beach); the nearest to the bot.
 * Null when there is none.
 */
export function inlandCell(at: CellLookup, from: Vec3Like, throwers: Array<{ eye: Vec3Like }>, sees: (eye: Vec3Like, cell: Vec3Like) => boolean, within = 16, edge: Vec3Like[] = [], wide: { reach: number; walkable: ReadonlySet<string> } | null = null): Vec3Like | null {
  let best: { cell: Vec3Like; d: number } | null = null;
  const fx = Math.floor(from.x);
  const fy = Math.floor(from.y);
  const fz = Math.floor(from.z);
  // 19a (`wide`): the throw's real reach, and only cells a walk on land gets to (landReach).
  const reach = wide?.reach ?? OUT_OF_THROW;
  for (const [dx, dz, d] of offsetsByDistance(within)) {
    {
      if (best) break;
      for (const dy of [0, 1, -1, 2, -2]) {
        const c = new Vec3(fx + dx, fy + dy, fz + dz);
        if (wide && !wide.walkable.has(`${c.x},${c.y},${c.z}`)) continue;
        if (standOnLand(at, c.x, c.z, c.y - 1) !== c.y) continue;
        // Two from the water's edge: no water beside or under the cells round it.
        let wet = false;
        for (let ex = -2; ex <= 2 && !wet; ex++) for (let ez = -2; ez <= 2 && !wet; ez++) for (const ey of [-1, 0]) if (holdsWater(at(c.offset(ex, ey, ez)))) wet = true;
        if (wet) continue;
        const cell = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
        const eyes = { x: cell.x, y: cell.y + 1.62, z: cell.z };
        const safe = [...throwers.map((t) => t.eye), ...edge].every((e) => Math.hypot(e.x - cell.x, e.z - cell.z) >= reach || !sees(e, eyes));
        if (!safe) continue;
        best = { cell, d };
        break;
      }
    }
  }
  return best?.cell ?? null;
}

/**
 * 19a (`wide`): the cells a bot standing at `from` gets to on land within `within` (walls.ts wayOutCells: walked, stepped
 * up one, dropped onto ground within 3), the water shut (no swim and no fall into it), as "x,y,z" of the feet's cells. The
 * flight's inland cell is one of them: z19f-s7's was a pocket of cave air inside the cliff over the beach, 9 off and no way
 * to it, and the walk ran 12 s along the shore in the thrower's sight.
 */
export function landReach(at: CellLookup, from: Vec3Like, within = 16): Set<string> {
  const SHUT = { name: "fire", boundingBox: "empty" };
  const dry: WayLookup = (x, y, z) => {
    const b = at(new Vec3(x, y, z));
    return b && holdsWater(b) ? SHUT : b;
  };
  const feet = landingOf(dry, { x: Math.floor(from.x), y: Math.floor(from.y + 0.05), z: Math.floor(from.z) });
  return new Set(wayOutCells(dry, feet, 2500, within).filter((c) => !c.swim).map((c) => `${c.x},${c.y},${c.z}`));
}

/** The land cell within `within` furthest from the water's edge (two or more from it), the nearest of those; null with no edge or no such cell. */
export function furthestFromEdge(at: CellLookup, from: Vec3Like, edge: Vec3Like[], within = 16): { cell: Vec3Like; off: number } | null {
  if (edge.length === 0) return null;
  let best: { cell: Vec3Like; off: number; d: number } | null = null;
  const fx = Math.floor(from.x);
  const fy = Math.floor(from.y);
  const fz = Math.floor(from.z);
  for (const [dx, dz, d] of offsetsByDistance(within)) {
    for (const dy of [0, 1, -1, 2, -2]) {
      const c = new Vec3(fx + dx, fy + dy, fz + dz);
      if (standOnLand(at, c.x, c.z, c.y - 1) !== c.y) continue;
      const cell = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
      const off = Math.min(...edge.map((e) => Math.hypot(e.x - cell.x, e.z - cell.z)));
      if (!best || off > best.off + 0.5) best = { cell, off, d };
      break;
    }
  }
  return best ? { cell: best.cell, off: Math.round(best.off * 10) / 10 } : null;
}

// ---- drw1: a drowned in the sword's reach is struck at once, in the water too (the owner's word of 2026-12-08) ----------
//
// The owner (2026-12-08, translated): watching the bot fight drowned while it swam at the water's surface, "it always lets
// itself be hit before it strikes back; that is very dangerous behaviour. It can strike as soon as the mob is in reach, as it
// does elsewhere: why does it wait so long, or let itself be struck? This must be changed." In the water three things held
// the sword back (docs/phases/drw1.md):
//   1. the flight (fleeDrowned) struck nothing: the answer to hits and the defend reflex leave a drowned to it while the bot
//      is in the water (6d, drownedOutOfBounds), so one that caught up struck the swimming bot at will;
//   2. 8f's cornered fight began only once a leg had stood still a second with one at hand, or the legs had got nowhere;
//   3. in it a drowned was fought by 7s's zombie window (shield.ts plainWindow): with a shield the sword waited for its swing
//      (SWUNG_WITHIN) or 3 s of quiet, its blow first every time.
// z24a (the line 0fa94fb2, 167.5 to 167.8 min, at night, iron and a shield, treading at the foot of a bank one over the
// water's top): the swim to land stood still twice, 4 blows at the shield down, and the cornered fight "went out of reach
// after 2 hits", then "after 1 hits". So, behind drownedStrikeKnobs:
//   flight:   through the whole flight a drowned within the sword's reach (vanilla.ts entityInReach: the eyes to its box, in
//             sight) is struck on the weapon's cooldown, the look to it for the stroke and back to the leg's steering at the
//             next tick: no chase and no stop, the legs go on (6d's and 6i's "away from drowned" stays). The weapon is taken
//             into the hand once one is within STRIKE_READY (its cooldown runs before it is in reach);
//   cornered: 8f's cornered fight strikes a drowned on the cooldown from the first moment in reach, no wait for its swing;
//   shield:   in that fight the shield up between the strokes, raised after one and down for the next (it holds none back).
//             Off: the server drill's cornered fights with it on blocked no blow in 23 fights (the drowned strikes right after
//             the stroke, before a shield raised 150 ms later blocks), and the blows were as many without it; the owner's
//             word on the zombie kind: "Not needed for normal zombies, they simply get killed by several direct
//             blows". On for a measurement only.
// No chase into the water; a trident drowned out of reach fled from as before (19a, 14n); 7s's window on land and the defend
// reflex's rules for land unchanged.

/** drw1: the switches (the server tests' line with `flight` and `cornered` off). */
export const drownedStrikeKnobs = { flight: true, cornered: true, shield: false };

/** drw1: the server test's arm: the fix (true) or the line (false); `shield` is set on its own. */
export function setDrownedStrikeArm(fix: boolean): void {
  drownedStrikeKnobs.flight = fix;
  drownedStrikeKnobs.cornered = fix;
}

/** drw1: a drowned this near (centre to centre) has the weapon taken into the hand (its cooldown runs before it is in reach). */
export const STRIKE_READY = 8;
/** drw1: drowned further than this (centre to centre) are not looked at for a stroke (the sword reaches 3 from the eyes). */
const STRIKE_LOOK = 5;

/** drw1 (`flight`): what the flight's stroke is read from. */
export interface FlightStrikeView {
  /** A drowned within the sword's reach and in sight (vanilla.ts entityInReach). */
  inReach: boolean;
  /** The weapon (combat.ts chooseWeapon) is in the hand. */
  weaponHeld: boolean;
  /** No other action holds the hand (a dig, a block set, an equip) and no item is in use (a shield up, a meal). */
  handFree: boolean;
  /** Riding a boat (7m: the ride is the way from them). */
  riding: boolean;
  /** Since the last stroke, and since the weapon came into the hand: the cooldown runs from both. */
  sinceStrikeMs: number;
  sinceHeldMs: number;
  /** The weapon's cooldown (combat.ts cooldownMs). */
  gapMs: number;
}

/** drw1 (`flight`, pure): whether the flight strikes the drowned in reach now: in reach, the weapon in the free hand, its cooldown run. */
export function flightStrikeNow(v: FlightStrikeView, on = drownedStrikeKnobs.flight): boolean {
  return on && !v.riding && v.handFree && v.weaponHeld && v.inReach && v.sinceStrikeMs >= v.gapMs && v.sinceHeldMs >= v.gapMs;
}

/** drw1 (`flight`, pure): whether the flight takes the weapon into the hand now: carried and not held, the hand free, a drowned within STRIKE_READY. */
export function flightTakesWeapon(v: { weapon: string | null; held: string | null; handFree: boolean; riding: boolean; nearest: number | null }, on = drownedStrikeKnobs.flight): boolean {
  return on && !v.riding && v.handFree && v.weapon !== null && v.held !== v.weapon && v.nearest !== null && v.nearest <= STRIKE_READY;
}

/**
 * drw1 (`cornered`, `shield`; pure): what 8f's cornered fight passes the shield fight (shield.ts fightMeleeWithShield) for a
 * drowned: on the cooldown from the first moment in reach, and the shield between the strokes or not. Nothing with the
 * knob off (7s's zombie window, the line).
 */
export function corneredFightOptions(knobs: { cornered: boolean; shield: boolean } = drownedStrikeKnobs): { onCooldown?: true; shieldBetween?: false } {
  if (!knobs.cornered) return {};
  return knobs.shield ? { onCooldown: true } : { onCooldown: true, shieldBetween: false };
}

/**
 * drw2 (drownedReach.ts, docs/phases/drw2.md): what a start elsewhere than the flight gives FlightStrikes (the defend reflex's
 * stand at the shore, the surface reflex's way up). None from the flight: drw1's strokes as they were.
 */
export interface FlightStrikesOptions {
  /** The switch the strokes and the weapon's taking go by; unset, drw1's drownedStrikeKnobs.flight. */
  on?: () => boolean;
  /** The hand held besides its lock and an item in use (the surface reflex's way: the pathfinder's own dig or block set). */
  heldBesides?: (bot: Bot) => boolean;
  /** The jump the way holds is held on through a stroke (shield.ts strike lets go of a jump of its own, the way's with it). */
  keepJump?: boolean;
}

/**
 * drw1 (`flight`): the flight's strokes at a drowned in reach, beside its legs. Each physics tick: the weapon into the hand
 * once a drowned is within STRIKE_READY (flightTakesWeapon), and the nearest drowned within the sword's reach struck on the
 * weapon's cooldown (flightStrikeNow), the look to it for the stroke; at the next tick, the look back where the leg had it
 * unless the leg's own steering turned it meanwhile. Paused while 8f's cornered fight strikes itself. drw2: started elsewhere
 * too, with its options (FlightStrikesOptions).
 */
export class FlightStrikes {
  strokes = 0;
  /** Each drowned struck. */
  readonly struck = new Set<number>();
  private lastStrike = 0;
  /** What the hand held at the last tick, and since when: a weapon held as the flight begins counts as held long since. */
  private heldName: string | null;
  private heldSince = 0;
  private taking = false;
  private stopped = false;
  private turned: { yaw: number; pitch: number; back: { yaw: number; pitch: number } } | null = null;

  constructor(
    private readonly ctx: ActionContext,
    private readonly weaponOf: (bot: Bot) => string | null,
    private readonly gapOf: (weapon: string | null) => number,
    private readonly options: FlightStrikesOptions = {}
  ) {
    this.heldName = ctx.bot.heldItem?.name ?? null;
  }

  private pausedNow = false;

  get paused(): boolean {
    return this.pausedNow;
  }

  /** Paused while 8f's cornered fight strikes itself; on again, the next stroke a cooldown after its end (its last stroke's time is its own). */
  set paused(on: boolean) {
    if (this.pausedNow && !on) this.lastStrike = Date.now();
    this.pausedNow = on;
  }

  start(): this {
    this.ctx.bot.on("physicsTick", this.tick);
    return this;
  }

  stop(): void {
    this.stopped = true;
    this.ctx.bot.removeListener("physicsTick", this.tick);
  }

  private readonly tick = (): void => {
    const { bot } = this.ctx;
    if (!bot.entity || this.ctx.signal.aborted) return;
    const turned = this.turned;
    this.turned = null;
    // The look back where the leg had it, a tick after the stroke's (sent by then), unless the leg turned it itself.
    if (turned && Math.abs(bot.entity.yaw - turned.yaw) < 1e-3 && Math.abs(bot.entity.pitch - turned.pitch) < 1e-3) void bot.look(turned.back.yaw, turned.back.pitch, true);
    const held = bot.heldItem?.name ?? null;
    const now = Date.now();
    if (held !== this.heldName) {
      this.heldName = held;
      this.heldSince = now;
    }
    if (this.pausedNow || this.stopped) return;
    const here = bot.entity.position;
    const drowned = Object.values(bot.entities)
      .filter((e) => e.name === "drowned" && !!e.position && e.isValid !== false && !isDead(bot, e))
      .map((e) => ({ e, d: e.position.distanceTo(here) }))
      .sort((a, b) => a.d - b.d);
    if (drowned.length === 0) return;
    const weapon = this.weaponOf(bot);
    const riding = ridingBoat(bot);
    // drw2: the switch and the hand's other holds of a start elsewhere (FlightStrikesOptions); the flight's as drw1 built them.
    const on = this.options.on ? this.options.on() : drownedStrikeKnobs.flight;
    const handFree = !this.ctx.hand.locked && !bot.usingHeldItem && !this.taking && !(this.options.heldBesides?.(bot) ?? false);
    if (flightTakesWeapon({ weapon, held, handFree, riding, nearest: drowned[0].d }, on)) {
      this.take(weapon!);
      return;
    }
    let target: Entity | undefined;
    let point: Vec3 | undefined;
    for (const { e, d } of drowned) {
      if (d > STRIKE_LOOK) break;
      const reach = entityInReach(bot, e);
      if (reach.ok) {
        target = e;
        point = reach.point;
        break;
      }
    }
    if (!target || !point) return;
    if (!flightStrikeNow({ inReach: true, weaponHeld: weapon !== null && held === weapon, handFree, riding, sinceStrikeMs: now - this.lastStrike, sinceHeldMs: now - this.heldSince, gapMs: this.gapOf(weapon) }, on)) return;
    const back = { yaw: bot.entity.yaw, pitch: bot.entity.pitch };
    void bot.lookAt(point, true);
    this.turned = { yaw: bot.entity.yaw, pitch: bot.entity.pitch, back };
    let made = false;
    // drw2 (`keepJump`): the way up's own jump, held before the stroke, held on after it.
    const jumpHeld = this.options.keepJump === true && bot.getControlState?.("jump") === true;
    try {
      // shield.ts strike: at once off the ground (afloat); on the ground with a mob to spare in the sweep's reach, from a jump.
      made = strike(bot, target);
    } catch {
      return;
    } finally {
      if (jumpHeld && !bot.getControlState("jump")) bot.setControlState("jump", true);
    }
    if (!made) return;
    this.lastStrike = now;
    this.strokes += 1;
    this.struck.add(target.id);
  };

  private take(weapon: string): void {
    this.taking = true;
    void this.ctx.hand
      .run(() => equipUnlocked(this.ctx, weapon), { signal: this.ctx.signal, ms: 1000, what: "the weapon for a drowned near" })
      .catch(() => undefined)
      .finally(() => {
        this.taking = false;
      });
  }

  /** The drowned struck that died. */
  killed(): number {
    const { bot } = this.ctx;
    return [...this.struck].filter((id) => deathOf(bot, id) !== null || (bot.entities[id] ? isDead(bot, bot.entities[id]) : false)).length;
  }

  /** What the flight says of it: "" when it struck none. */
  text(): string {
    if (this.strokes === 0) return "";
    const killed = this.killed();
    return `struck ${this.strokes} time${this.strokes === 1 ? "" : "s"} at ${this.struck.size > 1 ? `${this.struck.size} drowned` : "a drowned"} in reach on the way${killed > 0 ? `, ${killed} killed` : ""}`;
  }
}

// ---- 8f: a drowned at hand while the flight cannot move ---------------------------------------------
//
// z2c-s7 (41.55 to 42.13 min, the line d94cf00): in a hole one cell across at its stair's foot, over an aquifer under a
// stone ceiling, the bank one too high all round, the flight from a drowned found the land a block off and no way to it;
// the drowned came to 0.5 to 1 and struck about once a second (17 hurt records), health 20 to 0 in 22 s, the shield down the
// whole time and no blow struck back. The owner's rule stays: away from drowned always, a raised shield in water slows
// the bot. Only when the flight cannot move (a leg that stood still with a drowned at hand, flightStall.ts's watch; or
// its legs done with the bot where it began, still in the water) with one at hand: the shield toward it and blows
// back (a drowned has 20 health, a stone sword takes it in 4) by the zombie kind's window (shield.ts plainWindow: it
// strikes every 20 ticks), then the flight again. drw1 (above): with drownedStrikeKnobs.cornered on the cooldown instead.

/** 8f: a drowned this near (centre to centre) is at hand: it strikes (7s's STALL_REACH). */
export const DROWNED_AT_HAND = 3;
/** 8f: the flight's legs got the bot less far than this from where they began: it did not move. */
export const CORNER_NO_GAIN = 1.5;
/** 8f: a cornered fight lasts at most this long; then the flight again. */
const CORNERED_FIGHT_MS = 12000;
/** 8f: at most this many cornered fights in one flight. */
const CORNERED_ROUNDS = 3;

/**
 * 8f: whether the bot, in the water, is cornered by a drowned (pure): one at hand, and the flight cannot move (a leg
 * that stood still with one at hand, or its legs done with the bot less than CORNER_NO_GAIN from where they began).
 * Never on land (a drowned that walks up there is fought as a zombie, the defend reflex's).
 */
export function corneredBy(state: { botInWater: boolean; atHand: number; stalled: boolean; moved: number }): boolean {
  return state.botInWater && state.atHand > 0 && (state.stalled || state.moved < CORNER_NO_GAIN);
}

/** 8f: the drowned at hand, nearest first, as the stall watch reads mobs. */
async function drownedAtHand(bot: Bot): Promise<EntityInfo[]> {
  const { nearbyEntities } = await import("./observe");
  return nearbyEntities(bot, { kind: "hostile", maxDistance: DROWNED_AT_HAND }).filter((e) => e.name === "drowned");
}

/** 8f: the cornered fight with the drowned at hand: by the shield rule (a thrower's throws on the shield, the sword between). */
async function fightCornered(ctx: ActionContext, id: number): Promise<string> {
  const { bot } = ctx;
  const { fightMeleeWithShield, fightWithShield, shieldedPlain, shieldKind } = await import("./shield");
  const { chooseWeapon } = await import("./combat");
  const e = bot.entities[id];
  if (!e) return "the drowned at hand is gone";
  const weapon = chooseWeapon(bot);
  // Afloat as a player holds jump, the eyes over the water where it has air over it (in the server test the fight let
  // the bot sink to the hole's floor, the eyes under, air 20 to 4).
  const tread = inWater(bot);
  if (tread) bot.setControlState("jump", true);
  try {
    // drw1 (`cornered`, `shield`): a drowned on the cooldown from the first moment in reach (corneredFightOptions).
    const options = corneredFightOptions();
    const r = shieldKind(e as never) === "projectile" ? await fightWithShield(ctx, id, weapon, CORNERED_FIGHT_MS) : await fightMeleeWithShield(ctx, id, weapon, CORNERED_FIGHT_MS, (m) => m.name === "drowned" || shieldedPlain(m), options);
    return `${r.killed ? "fought the drowned at hand" : "fought back at the drowned at hand"} with ${weapon ?? "the fist"}${carriesShield(bot) && options.shieldBetween !== false ? " and the shield" : ""}: ${r.text}`;
  } finally {
    if (tread) bot.setControlState("jump", false);
  }
}

/**
 * The flight from drowned (6d): out of the water to the nearest land (landNear), then inland out of
 * the throwers' throw and sight (inlandCell); with no land in reach, away at the surface (swimAway).
 * 8f: its legs in the water watched (flightStall.ts StallWatch, a drowned at hand); cornered (corneredBy), the
 * cornered fight and the flight again.
 */
export async function fleeDrowned(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const { StallWatch } = await import("./flightStall");
  const { chooseWeapon, cooldownMs } = await import("./combat");
  let atHand: EntityInfo[] = [];
  const refresh = setInterval(() => {
    void drownedAtHand(bot).then((list) => {
      atHand = list;
    });
  }, 100);
  atHand = await drownedAtHand(bot);
  const stall = new StallWatch(bot, () => atHand).start();
  // drw1 (`flight`): a drowned in the sword's reach struck on the cooldown through the whole flight.
  const strikes = drownedStrikeKnobs.flight ? new FlightStrikes(ctx, chooseWeapon, cooldownMs).start() : null;
  try {
    const parts: string[] = [];
    for (let round = 0; ; round++) {
      const cuts = stall.count;
      const from = bot.entity.position.clone();
      parts.push(await fleeDrownedLegs(ctx, stall));
      atHand = await drownedAtHand(bot);
      const moved = bot.entity.position.distanceTo(from);
      if (round >= CORNERED_ROUNDS || !corneredBy({ botInWater: inWater(bot), atHand: atHand.length, stalled: stall.count > cuts, moved })) break;
      if (strikes) strikes.paused = true;
      try {
        parts.push(`cornered (${stall.count > cuts ? "a leg stood still" : `the legs got it ${moved.toFixed(1)} on`}, ${atHand.length > 1 ? `${atHand.length} drowned` : "a drowned"} at hand ${atHand[0].distance} off): ${await fightCornered(ctx, atHand[0].id)}`);
      } finally {
        if (strikes) strikes.paused = false;
      }
      if (!inWater(bot)) break;
    }
    const said = stall.text();
    const struck = strikes?.text() ?? "";
    return `${parts.join("; then ")}${struck ? `; ${struck}` : ""}${said ? `; ${said}` : ""}`;
  } finally {
    clearInterval(refresh);
    stall.stop();
    strikes?.stop();
  }
}

/** The flight's legs (fleeDrowned): each in the water under the stall watch, the rest cut once one stood still. */
async function fleeDrownedLegs(ctx: ActionContext, stall: import("./flightStall").StallWatch): Promise<string> {
  const { bot } = ctx;
  const { goTo } = await import("./nav");
  const { legWithSeal } = await import("./sealBehind");
  const start = bot.entity.position.clone();
  const drownedNow = (): Entity[] => Object.values(bot.entities).filter((e) => e.name === "drowned" && e.position && e.isValid !== false && e.position.distanceTo(bot.entity.position) <= 32);
  const lines: string[] = [];
  // 8f: a leg in the water under the stall watch: true when it stood still with a drowned at hand (cut).
  let stood = false;
  const leg = async (what: string, run: (c: ActionContext) => Promise<unknown>): Promise<void> => {
    if (stood) return;
    // Afloat while the leg plans (it steers the keys itself once it moves): the plan of a swim that finds no way took
    // 6 s in the server test, the bot sinking to the hole's floor meanwhile, the eyes under.
    if (inWater(bot)) bot.setControlState("jump", true);
    try {
      await legWithSeal(ctx, null, async (c) => {
        await run(c);
        // A leg whose own steps let the cut go by is cut all the same.
        throwIfAborted(c);
      }, stall, what);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      if (error instanceof Error && /stood still with a mob at hand/.test(error.message)) {
        stood = true;
        lines.push(`${what} cut: it stood still with a drowned at hand`);
      }
    } finally {
      bot.setControlState("jump", false);
    }
  };
  const walk = async (c: ActionContext, to: Vec3Like, timeoutMs: number): Promise<string | null> => {
    try {
      await goTo(c, to, { range: 1, timeoutMs });
      return null;
    } catch (error) {
      if (c.signal.aborted) throw error;
      return error instanceof Error ? error.message.slice(0, 140) : String(error);
    }
  };
  if (inWater(bot)) {
    const p = bot.entity.position;
    const top = surfaceY(bot, p.x, p.z, p.y) ?? Math.floor(p.y);
    // 7m: with a block to set as a step against a bank two over the water's top, such a bank is land too.
    const { stepBlock } = await import("./swim");
    const { PILLAR_BLOCKS } = await import("./pillar");
    const step = stepBlock(bot, PILLAR_BLOCKS) !== null;
    // 6i: at sea with none within 28, land up to 64 off (z1b A at 52.2 min: "away at the surface" from a
    // drowned that followed, 150 blocks further out to sea; a melee drowned is outswum, a throw is not stopped
    // by distance alone, land ends both).
    // 19a (`wide`, the owner's "widely"): with no full kit, the land away from the nearest thrower first (z19f-s7: the nearest
    // land was the beach beside it, the swim there along its throws), else the nearest as before.
    const thrower = tridentDodgeKnobs.wide && withoutKit(bot) ? drownedNow().filter((e) => throwsTridents(e)).sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0] : undefined;
    const awayLand = thrower ? landNear((q) => bot.blockAt(q), p, top, drownedNow().map((e) => e.position), LAND_WITHIN, { step, away: thrower.position }) : null;
    const land = awayLand ?? landNear((q) => bot.blockAt(q), p, top, drownedNow().map((e) => e.position), LAND_WITHIN, { step }) ?? landNear((q) => bot.blockAt(q), p, top, drownedNow().map((e) => e.position), FAR_LAND_WITHIN, { step });
    // 7m: by boat when one is carried and the land is far or none (z1t-s3 carried a spruce boat to its death):
    // a boat makes 8 blocks a second, a drowned cannot keep up, the eyes stay out of the water.
    const { BOAT_FLIGHT_FROM } = await import("./boatWater");
    let boatTried = false;
    if (carriedBoat(bot) && (!land || land.distance > BOAT_FLIGHT_FROM)) {
      boatTried = true;
      const rowed = await fleeByBoat(ctx, land);
      if (rowed) lines.push(rowed);
    }
    if (land && inWater(bot)) {
      // The swim at the surface first (the pathfinder's own plan from the water took 17 s for 14 in the
      // server test, among the drowned), then a walk for the last step out.
      const { goUnderWater, swimAcross } = await import("./swim");
      // Far land (6i): goTo's crossing, legs under the surface with a breath before each, quicker than a drowned swims.
      // 8f: each leg under the stall watch (a drowned at hand and the bot standing still cuts it).
      // 10q: to a bank two over the water (a step's), the swim to the water at its foot: a swim to its stand found no way
      // after up to 4.5 s of plans, the bot afloat and still among the drowned (z10k-s5: "the swim to land: 0.0 in 1.0 s",
      // the leg cut before the way out, which sets the step, was ever tried).
      // 13a: so too to a bank one over the water's top (landNear gives its foot): z12a-s8 at the water's edge, the bank a
      // block off, the swim's plans to its stand found no way, the bot treading water in the corner with jump alone while a
      // drowned struck it, the leg cut, the way out never tried, dead. The bot at the foot already: no swim, the way out.
      const swimTo = land.water ?? land.at;
      const atFoot = !!land.water && Math.floor(land.water.x) === Math.floor(bot.entity.position.x) && Math.floor(land.water.z) === Math.floor(bot.entity.position.z);
      if (!atFoot)
        await leg("the swim to land", async (c) => {
          const swim = land.distance <= LAND_WITHIN ? goUnderWater(c, swimTo, { range: 1, way: "swim", preferSurface: true, timeoutMs: Math.round(3000 + land.distance * 500) }) : swimAcross(c, swimTo.x, swimTo.z, 1);
          await swim.catch((error: unknown) => {
            if (c.signal.aborted) throw error;
          });
        });
      // 7m: out onto the bank as a player gets out (swim.ts outOfWater): onto land level with the water, or by
      // carried blocks set as a step (a stair of two) against a higher bank, else a step dug into it (z1t-s3: five
      // swims to an iceberg two over the water stopped against it, the walk's 5 s timed out each time, and
      // outOfWater, which only a walk's "stuck" called, never came).
      let climbed: string | null = null;
      if (inWater(bot)) {
        const { outOfWater } = await import("./swim");
        await leg("the way out onto the bank", async (c) => {
          climbed = await outOfWater(c, land.at).catch((error: unknown) => {
            if (c.signal.aborted) throw error;
            return null;
          });
        });
      }
      const onLand = !inWater(bot);
      let failed: string | null = null;
      if (inWater(bot) || (climbed && Math.hypot(bot.entity.position.x - land.at.x, bot.entity.position.z - land.at.z) > 1.5)) {
        await leg("the walk to land", async (c) => {
          failed = await walk(c, land.at, Math.round(3000 + land.distance * 300));
        });
      }
      lines.push(!inWater(bot) ? `out of the water onto land at (${Math.floor(land.at.x)}, ${land.at.y}, ${Math.floor(land.at.z)}), ${land.distance} off${land.past ? `, past ${land.past} drowned` : ""}${climbed ? `: ${climbed}` : ""}${onLand && failed ? ` (the walk on: ${failed})` : ""}` : `the swim to land at (${Math.floor(land.at.x)}, ${land.at.y}, ${Math.floor(land.at.z)}) did not get out${failed ? `: ${failed}` : ""}`);
      // 7m: the boat when the swim did not get out.
      if (inWater(bot) && !boatTried && carriedBoat(bot)) {
        boatTried = true;
        const rowed = await fleeByBoat(ctx, land);
        if (rowed) lines.push(rowed);
      }
    } else if (inWater(bot) && !land) {
      // At sea with no land in reach: away at the surface from the nearest, out of its throw and sight.
      const nearest = drownedNow().sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
      if (!nearest) return `${lines.length ? `${lines.join("; ")}; ` : ""}no land within 28 and the drowned gone`;
      let away = "";
      await leg("the swim away", async (c) => {
        away = await swimAway(c, nearest.id, OUT_OF_THROW + 3);
      });
      if (/^no open water/.test(away)) lastNoWay.set(bot, Date.now() + AGAIN_MS);
      return `${lines.length ? `${lines.join("; ")}; ` : ""}no land within ${LAND_WITHIN}: ${away || "the swim away cut"}`;
    }
  }
  if (!inWater(bot)) {
    // On land: inland, out of the throw and the sight of every thrower in the water.
    const eye = (e: Entity): Vec3Like => e.position.offset(0, (e.height ?? 1.95) * 0.85, 0);
    // 6i: every thrower, in the water or on land (drownedRule).
    const throwers = drownedNow().filter((e) => throwsTridents(e));
    const sees = (from: Vec3Like, to: Vec3Like): boolean => {
      const a = new Vec3(from.x, from.y, from.z);
      const b = new Vec3(to.x, to.y, to.z);
      const d = a.distanceTo(b);
      return d > 0.5 && !bot.world.raycast(a, b.minus(a).normalize(), d);
    };
    const look: CellLookup = (q) => bot.blockAt(q);
    const edge = waterEdge(look, bot.entity.position);
    const here = bot.entity.position;
    // 19a (`wide`): with no full kit and a thrower about, out of its sight or its throw's real reach, to a cell a walk on land
    // gets to; none such, or still in its sight after the walk, the walls (below) instead of a stand in its sight.
    const wide = tridentDodgeKnobs.wide && throwers.length > 0 && withoutKit(bot);
    const safe = inlandCell(look, here, throwers.map((e) => ({ eye: eye(e) })), sees, 16, edge, wide ? { reach: TRIDENT_REACH, walkable: landReach(look, here, 16) } : null);
    // None out of their sight: the furthest from the water's edge, when that is further than here (19a: not with `wide`).
    const hereOff = edge.length ? Math.min(...edge.map((e) => Math.hypot(e.x - here.x, e.z - here.z))) : Infinity;
    const far = safe || wide ? null : furthestFromEdge(look, here, edge);
    const cell = safe ?? (far && far.off >= hereOff + 2 ? far.cell : null);
    const at = (c: Vec3Like): string => `(${Math.floor(c.x)}, ${c.y}, ${Math.floor(c.z)})`;
    const there = !!cell && Math.abs(cell.x - here.x) < 0.8 && Math.abs(cell.z - here.z) < 0.8 && Math.abs(cell.y - here.y) < 1;
    if (cell && !there) {
      const failed = await walk(ctx, cell, 12000);
      lines.push(failed ? `the walk inland to ${at(cell)} stopped: ${failed}` : safe ? `inland to ${at(cell)}, out of the throw and sight of the water's edge and of ${throwers.length} with a trident` : `inland to ${at(cell)}, ${far!.off} from the water's edge (no cell within 16 out of its sight)`);
    }
    // 19a: a thrower within its reach that sees the bot's eyes now.
    const seenBy = wide ? drownedNow().find((e) => throwsTridents(e) && e.position.distanceTo(bot.entity.position) <= TRIDENT_REACH && sees(eye(e), bot.entity.position.offset(0, 1.62, 0))) : undefined;
    if (seenBy) {
      const { bunker, wallPlanOf } = await import("./reflexes");
      const off = Math.round(seenBy.position.distanceTo(bot.entity.position));
      // Where they close: here, else the nearest cell a walk gets to within WALLS_WITHIN where they do (z19f-s7's beach: its
      // cell over the water's edge has nothing to set the water's side against; the server test's walls there went up on 3
      // of 4 sides or none, "north nothing to place against", the one beside it closes).
      let moved = "";
      if (!wallPlanOf(bot).canClose) {
        const p = bot.entity.position;
        const spot = [...landReach(look, p, WALLS_WITHIN)]
          .map((k) => k.split(",").map(Number))
          .map(([x, y, z]) => new Vec3(x, y, z))
          .sort((a, b) => a.offset(0.5, 0, 0.5).distanceTo(p) - b.offset(0.5, 0, 0.5).distanceTo(p))
          .find((c) => wallPlanOf(bot, c).canClose);
        if (spot) {
          try {
            await goTo(ctx, { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 }, { range: 0, timeoutMs: 6000 });
            moved = `to (${spot.x}, ${spot.y}, ${spot.z}), where they close; `;
          } catch (error) {
            if (ctx.signal.aborted) throw error;
            moved = `not to (${spot.x}, ${spot.y}, ${spot.z}) where they close (${error instanceof Error ? error.message.slice(0, 80) : String(error)}); `;
          }
        }
      }
      lines.push(`${safe ? "still " : ""}in the sight of a drowned with a trident ${off} off${safe ? "" : ", no cell a walk gets to within 16 out of it"}: the walls against it: ${moved}${await bunker(ctx, { wallsFirst: true })}`);
      lastNoWay.set(bot, Date.now() + AGAIN_MS);
    } else if (!cell || there || !safe) {
      // Nothing better than here (or there now): not again for a while; the shield is up at the throws then (the guard).
      lastNoWay.set(bot, Date.now() + AGAIN_MS);
      if (!cell || there) lines.push(`no cell within 16 further out of the throw than here (${Number.isFinite(hereOff) ? `${Math.round(hereOff)} from the water's edge` : "no water's edge near"}): the shield at the throws`);
    }
  }
  const left = drownedNow();
  const nearest = left.length ? Math.round(Math.min(...left.map((e) => e.position.distanceTo(bot.entity.position)))) : null;
  return `${lines.join("; ") || "away"}; ${Math.round(bot.entity.position.distanceTo(start))} blocks from where it started, ${inWater(bot) ? "still in the water" : "on land"}${nearest === null ? ", no drowned near" : `, the nearest drowned ${nearest} off`}`;
}

/**
 * 7m: the flight by boat (boatWater.ts rowTo): to the land the swim would have made for, else the nearest
 * land in sight (swim.ts nearestLand, a bank one high or lower first), else 40 away from the nearest drowned
 * at the surface; out at the end, the boat taken back where it floats beside (no swim for its drop with the
 * drowned about). What it did, or null when it could not set the boat or get in (the swim then).
 */
async function fleeByBoat(ctx: ActionContext, land: LandPick | null): Promise<string | null> {
  const { bot } = ctx;
  const { rowTo } = await import("./boatWater");
  const { nearestLand } = await import("./swim");
  let target: Vec3Like | null = land ? { x: Math.floor(land.at.x), y: land.at.y, z: Math.floor(land.at.z) } : null;
  if (!target) {
    const far = nearestLand(bot, 160);
    if (far) target = far.position;
  }
  let away = false;
  if (!target) {
    const here = bot.entity.position;
    const near = Object.values(bot.entities).filter((e) => e.name === "drowned" && e.position && e.isValid !== false).sort((a, b) => a.position.distanceTo(here) - b.position.distanceTo(here))[0];
    const dir = near ? awayDirections(here, near.position)[0] : undefined;
    const [dx, dz] = dir ?? [1, 0];
    target = { x: Math.floor(here.x + dx * 40), y: Math.floor(here.y), z: Math.floor(here.z + dz * 40) };
    away = true;
  }
  try {
    const r = await rowTo(ctx, { x: target.x + 0.5, z: target.z + 0.5 }, { land: away ? null : target, range: away ? 3 : 1.5, swimForDrop: () => !drownedWithin(bot, 12), timeoutMs: 30000 });
    const what = away ? `40 away from them at sea` : `to land at (${target.x}, ${target.y}, ${target.z})`;
    return `by boat ${what}: rowed ${r.rode} blocks in ${r.rideSeconds} s (${r.outcome}), out ${r.out === "land" ? "onto the land" : r.out === "boat_top" ? "onto the boat's top and from the water" : "into the water"}${r.hits ? `, hit ${r.hits} times in the boat` : ""}${r.boatBack ? ", the boat back" : ", the boat left where it floats"}`;
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof Error && /aborted/.test((error as { code?: string }).code ?? ""))) throw error;
    return `no flight by boat: ${error instanceof Error ? error.message.slice(0, 140) : String(error)}`;
  }
}

/**
 * A fight with a drowned held to the land (6d): the context for it, whose signal also stops the fight
 * the moment the bot is in the water or the drowned is back in it (the defend reflex's chase would
 * follow it in: a hit knocks it back into the shallows). For any other mob the context as it is.
 */
export function boundedAgainstDrowned(ctx: ActionContext, targetId: number): { ctx: ActionContext; stop: () => void } {
  const { bot } = ctx;
  if (bot.entities[targetId]?.name !== "drowned") return { ctx, stop: () => undefined };
  const inner = new AbortController();
  const onAbort = (): void => inner.abort(ctx.signal.reason);
  if (ctx.signal.aborted) inner.abort(ctx.signal.reason);
  else ctx.signal.addEventListener("abort", onAbort);
  const timer = setInterval(() => {
    const e = bot.entities[targetId];
    if (!e || inner.signal.aborted) return;
    if (drownedOutOfBounds(bot, e)) inner.abort(inWater(bot) ? "the bot is in the water: no fight with a drowned there" : "the drowned is back in the water: not gone after");
  }, 100);
  return {
    ctx: { ...ctx, signal: inner.signal },
    stop: () => {
      clearInterval(timer);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
}
