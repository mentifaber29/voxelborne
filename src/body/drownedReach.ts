// Round drw2 (docs/phases/drw2.md): a drowned within the sword's reach is struck at once, from dry land at the shore and beside
// the surface reflex's way up, as drw1 (waterThreats.ts FlightStrikes) strikes one in the flight. The owner's word of 2026-12-08,
// drw1's order, here its open points 1 and 2: "he always lets himself be hit first before he strikes back himself, that is
// very dangerous behaviour, he can just strike quite normally, as he does otherwise, as soon as the mob is in reach".
//
// 1. At the shore, on land. z23e (the line bb0c2db4, 47.55 to 47.62 min, at night, full iron, the shield, the iron sword held):
//    the bot on a strip of sand one cell wide at (500.5, 63, 70) between a cliff and the sea, the water's top level with the
//    sand. A drowned at the water's edge, 0.8 to 1.3 off, struck it three times, 20 to 16.6, the shield down. The defend
//    reflex began at it ("attacked by drowned") each time it bobbed up with its feet at the water's top face (6d's inWater reads
//    the cells of the feet and the eyes: out of the water then) and was stopped 0.6 to 1.4 s later, "the drowned is back in the
//    water: not gone after" (waterThreats.ts boundedAgainstDrowned), no stroke made; while it was in the water the defend reflex
//    and the answer to hits left it altogether (drownedOutOfBounds: a drowned in the water is never gone after from the land).
//    drw1's drill showed the same after its flights got out onto a bank.
// 2. The surface reflex strikes nothing. z18c-s3 (the line of 2026-12-03, 62.42 to 62.93 min): three and two blows in two
//    `surface` reactions (the swims to the nearest air, 2.1 s and 1.1 s) from the drowned at the bot; drw1's strokes run in the
//    flight only. drw1's review, its `cornered` rep 1: 7 blows in the 11 s the surface reflex had the body, no stroke.
//
// So, behind drownedReachKnobs, on by default:
//   shore:   a drowned in the water within the sword's reach and in sight (vanilla.ts entityInReach: from the eyes to its box)
//            of the bot on dry land is the defend reflex's and the answer to hits' again (drownedLeftAlone), and it is struck
//            from where the bot stands (strikeFromShore): drw1's FlightStrikes on the weapon's cooldown beside a stand that
//            steers nothing. Never a step toward it, never into the water (6d's rule): no walk, no key. A drowned on land the
//            defend reflex fights as before; one that went back into the water from that fight is struck on from where the bot
//            stands, in place of the end "not gone after" (reflexes.ts, the defend's lines).
//   surface: drw1's FlightStrikes beside the surface reflex's way up (besideTheWayUp): the way keeps the body and its look; no
//            stroke while the hand is held (a door set, a dig, a block: the hand's lock, and the pathfinder's own dig or block,
//            pathfinderHolds); the look back to the way at the next tick (drw1's); the jump the way holds held on through a
//            stroke (shield.ts strike lets go of a jump of its own).
// Kept as they were: drw1's flight strokes and its cornered fight; the trident rules (19a, 14n: the flight from a thrower is
// read before the defend reflex in the tick, as before); 7s's zombie window on land; the shield rules (no shield between these
// strokes, drw1's word on the zombie kind); the flight from a group first (5r's group flight before the defend in the tick, and
// it cuts a defend that holds the bot); heal first (the low-health branch before the defend; a defend is cut at fleeAt,
// reflexes.ts FIGHTS): at low health no stroke from the shore, only the surface reflex's at a drowned already at the bot.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";
import { drownedOutOfBounds, FlightStrikes, inWater } from "./waterThreats";

/** drw2: the switches (the server tests' line with both off). */
export const drownedReachKnobs = { shore: true, surface: true };

/** drw2: the server test's arm: the fix (true) or the line (false). */
export function setDrownedReachArm(fix: boolean): void {
  drownedReachKnobs.shore = fix;
  drownedReachKnobs.surface = fix;
}

/** drw2 (`shore`): no drowned in the sword's reach this long, the one aimed at still in the water: the stand ends (not gone after). */
export const SHORE_OUT_OF_REACH_MS = 2000;
/** drw2 (`shore`): drowned within this (centre to centre) are read for the stand's reach (the sword reaches 3 from the eyes). */
const SHORE_LOOK = 6;

/** drw2 (`shore`, pure): a drowned struck from the shore: in the water, in the sword's reach and in sight, the bot not in the water. */
export function shoreStrikeNow(v: { drowned: boolean; botInWater: boolean; inWater: boolean; inReach: boolean }, on = drownedReachKnobs.shore): boolean {
  return on && v.drowned && !v.botInWater && v.inWater && v.inReach;
}

/**
 * The entity's feet or eyes in water, as waterThreats.ts reads the bot's, or water in the two cells under its feet: a drowned
 * a stroke knocked up out of the water is over it still, not out on land (the first rep of the drill's z23e: "out of the water
 * and out of reach" read 0.2 s after the second stroke, the drowned in the air over the sea).
 */
function overWater(bot: Bot, entity: Entity): boolean {
  if (inWater({ entity, blockAt: (p: Vec3) => bot.blockAt(p) } as never)) return true;
  const feet = entity.position.floored();
  return holdsWater(bot.blockAt(feet.offset(0, -1, 0))) || holdsWater(bot.blockAt(feet.offset(0, -2, 0)));
}

/** drw2 (`shore`): `entity` a drowned in the water (or over it) within the sword's reach and in sight of the bot on dry land (shoreStrikeNow). */
export function strikableFromShore(bot: Bot, entity: Entity | undefined): boolean {
  if (!drownedReachKnobs.shore || !entity?.position || entity.name !== "drowned" || !bot.entity || isDead(bot, entity)) return false;
  return shoreStrikeNow({ drowned: true, botInWater: inWater(bot), inWater: overWater(bot, entity), inReach: entityInReach(bot, entity).ok });
}

/**
 * drw2: a drowned the defend reflex and the answer to hits leave (6d's drownedOutOfBounds: any while the bot is in the water, one
 * in the water while the bot is on land), but for one strikable from the shore.
 */
export function drownedLeftAlone(bot: Bot, entity: Entity | undefined): boolean {
  return drownedOutOfBounds(bot, entity) && !strikableFromShore(bot, entity);
}

/** drw2 (`shore`): what the stand reads each moment. */
export interface ShoreStandView {
  botInWater: boolean;
  /** Some drowned within the sword's reach and in sight. */
  inReach: boolean;
  /** The one aimed at. */
  target: "in_water" | "on_land" | "dead" | "gone";
  /** Since a drowned was last in reach. */
  outOfReachMs: number;
}

/** drw2 (`shore`, pure): why the stand ends now, or null while it stands. A drowned in reach holds it, whichever. */
export function shoreStandEnd(v: ShoreStandView): string | null {
  if (v.botInWater) return "the bot is in the water: no fight with a drowned there";
  if (v.inReach) return null;
  if (v.target === "dead") return "it is dead";
  if (v.target === "gone") return "it is gone";
  if (v.target === "on_land") return "it is out of the water and out of reach: left to the fight on land";
  return v.outOfReachMs >= SHORE_OUT_OF_REACH_MS ? `out of the sword's reach in the water for ${SHORE_OUT_OF_REACH_MS / 1000} s: not gone after` : null;
}

/** drw2: the strokes' words: "N stroke(s) at a drowned (or at K drowned) in reach[, M killed]". */
function strokeWords(strikes: FlightStrikes): string {
  const killed = strikes.killed();
  const at = strikes.struck.size > 1 ? `${strikes.struck.size} drowned` : "a drowned";
  return `${strikes.strokes} stroke${strikes.strokes === 1 ? "" : "s"} at ${at} in reach${killed > 0 ? `, ${killed} killed` : ""}`;
}

/**
 * drw2 (`shore`): the defend reflex's fight at a drowned in the water within the sword's reach of the bot on dry land: the bot
 * stands where it is (no walk, no key), FlightStrikes strikes the nearest drowned in reach on the weapon's cooldown (the weapon
 * taken into the hand once one is within 8). Ends when none has been in reach for SHORE_OUT_OF_REACH_MS (the one aimed at in
 * the water), at once when none is in reach and it is dead, gone or out on land (the land's fight is the defend reflex's own),
 * and when the bot is in the water (the flight's). The reaction's limit and cuts as any defend's (fleeAt, a group, a hurt).
 */
export async function strikeFromShore(ctx: ActionContext, targetId: number): Promise<string> {
  const { bot } = ctx;
  const { chooseWeapon, cooldownMs } = await import("./combat");
  // Nothing steers the bot: the keys let go, it stands.
  bot.clearControlStates();
  const strikes = new FlightStrikes(ctx, chooseWeapon, cooldownMs, { on: () => drownedReachKnobs.shore }).start();
  const fighting = ctx.activity.fighting;
  ctx.activity.fighting = true;
  let lastInReach = Date.now();
  let end: string | null = null;
  try {
    while (end === null) {
      throwIfAborted(ctx);
      const now = Date.now();
      const here = bot.entity.position;
      const inReach = Object.values(bot.entities).some((e) => e.name === "drowned" && !!e.position && e.isValid !== false && !isDead(bot, e) && e.position.distanceTo(here) <= SHORE_LOOK && entityInReach(bot, e).ok);
      if (inReach) lastInReach = now;
      const target = bot.entities[targetId];
      const state: ShoreStandView["target"] = deathOf(bot, targetId) !== null || (target && isDead(bot, target)) ? "dead" : !target?.position || target.isValid === false ? "gone" : overWater(bot, target) ? "in_water" : "on_land";
      end = shoreStandEnd({ botInWater: inWater(bot), inReach, target: state, outOfReachMs: now - lastInReach });
      if (end === null) await sleep(ctx, 50);
    }
  } finally {
    strikes.stop();
    ctx.activity.fighting = fighting;
  }
  return `struck from where it stands at the water's edge, never into the water: ${strokeWords(strikes)}; ${end}`;
}

/** drw2 (`surface`): the hand held by the pathfinder's own dig or block set on the way up (not under the hand's lock). */
export function pathfinderHolds(bot: Bot): boolean {
  const pf = bot.pathfinder as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  return !!bot.targetDigBlock || !!pf?.isBuilding?.() || !!pf?.isMining?.();
}

/**
 * drw2 (`surface`): the surface reflex's way up (`way`) with drw1's strokes beside it at a drowned in the sword's reach: the way
 * keeps the body; no stroke while the hand is held (pathfinderHolds besides the lock); the look back to the way at the next tick;
 * the way's jump held on through a stroke. Its words after the way's: "struck N time(s) at a drowned in reach on the way up[, M
 * killed]" when it struck. The knob off: the way alone.
 */
export async function besideTheWayUp(ctx: ActionContext, way: () => Promise<string>): Promise<string> {
  if (!drownedReachKnobs.surface) return way();
  const { chooseWeapon, cooldownMs } = await import("./combat");
  const strikes = new FlightStrikes(ctx, chooseWeapon, cooldownMs, { on: () => drownedReachKnobs.surface, heldBesides: pathfinderHolds, keepJump: true }).start();
  try {
    const out = await way();
    if (strikes.strokes === 0) return out;
    const killed = strikes.killed();
    const at = strikes.struck.size > 1 ? `${strikes.struck.size} drowned` : "a drowned";
    return `${out}; struck ${strikes.strokes} time${strikes.strokes === 1 ? "" : "s"} at ${at} in reach on the way up${killed > 0 ? `, ${killed} killed` : ""}`;
  } finally {
    strikes.stop();
  }
}
