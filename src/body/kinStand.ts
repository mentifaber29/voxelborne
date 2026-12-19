// Round 12r, the death of z11j-s4 (2026-11-27, 263 min, server 4, the line 9777f97, "slain by Zombie" at (1361, 27,
// -8791), docs/phases/12r.md): full iron worn (15 points), a shield in the off hand, a stone sword, 5 blaze rods, food. A
// flight from a creeper slid off a ledge 13 down into a cave (17.5 to 10) beside a zombie; below, two zombies, a zombie
// villager and four creepers. From health 9 every answer was a flight: the low-health flight (fleeAt: 12 with the rods,
// 12 with two near) ran "5 blocks back the way it came", "a hostile came close again", eleven times in 48 s, the shield
// down at every blow (19 blows, none struck back); one zombie followed it to the end and killed it at 3 health. A zombie
// walks as fast as the bot runs a cave's turns; a flight that does not shake it hands it the back. What a player in that
// kit does: turns, the shield up, the sword after its blow (the owner's shield rule, feedback-shield-rule).
//
// So, inside the owner's flee-first rule (the flight first; feedback-flee-first): in the stand kit (STAND_KIT: iron
// armour or better worn, a shield carried, a stone sword or better), at low health, the mobs about only the walking melee
// kin (STAND_KIN: the zombie kinds, the spiders), at most KIN_STAND_UP_TO of them within 10 (KIN_AT_HAND_UP_TO
// at hand) and nothing else that can hurt
// the bot within 10 (no shooter in sight within 16; a creeper's are its own rules: the flight within 6 and the meeting
// when one fuses, both before this), once a flight from them failed within FAILED_FLIGHT_MS (a blow of theirs taken in it,
// or one of them within 5 at its end: "a hostile came close again"), the next answer is the stand: the kin at hand fought
// where the bot stands by the shield rule (shield.ts fightMeleeWithShield: up while it winds up, the sword after its
// blow), the one coming met facing it with the shield up (no chase), until none is within 8 or KIN_STAND_MS is up. A
// group (readDanger's flight, 7z's crowd) is run from before it, as ever.
import type { Bot } from "mineflayer";
import { sleep, type ActionContext } from "./context";
import { chooseWeapon } from "./combat";
import { stepBackFromEdge } from "./edge";
import { STALL_REACH } from "./flightStall";
import { standingOnPurpose } from "./hurtStanding";
import { knownHostiles } from "./mobKnown";
import type { EntityInfo } from "./observe";
import { KIT_ARMOUR } from "./plainCrowd";
import { guardTheRim } from "./rimFence";
import { carriesShield, fightMeleeWithShield, readyShield, shieldInOffHand } from "./shield";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";

/** The walking melee kin the stand is for: the zombie kinds on land and the spiders (never a drowned: the owner's word, run from it always, feedback-drowned-flee). */
export const STAND_KIN: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager", "spider", "cave_spider"]);
/** The swords of the stand kit: stone or better (a stone sword kills a zombie in 4 full strikes, an iron one too). */
export const STAND_KIT_SWORDS: ReadonlySet<string> = new Set(["stone_sword", "iron_sword", "diamond_sword", "netherite_sword"]);
/** The stand at most for this many of the kin within KIN_NEAR (the measure: docs/phases/12r.md section 7). */
export const KIN_STAND_UP_TO = 3;
/**
 * At most this many of them at hand (within KIN_AT_HAND, 7z's crowd distance) when the stand begins: one at a time as they come.
 * The measure (docs/phases/12r.md section 7): at health 7, two zombies at hand stood against 6 of 6 alive, both killed; three at
 * hand 2 dead of 6 (the flight first cost 3, the stand began at 4), no better than the line's flights.
 */
export const KIN_AT_HAND_UP_TO = 2;
/** At hand for the count above. */
export const KIN_AT_HAND = 3;
/** The kin counted, and nothing else that hurts allowed, this near. */
export const KIN_NEAR = 10;
/** A shooter in sight this near leaves the stand to the shooters' rules. */
const SHOOTER_SIGHT = 16;
/** The one the stand meets is this near at most (the low-health reflex looks within 8). */
export const KIN_FROM = 8;
/** A flight from them that failed this recently turns the next answer to the stand. */
export const FAILED_FLIGHT_MS = 20_000;
/** A flight failed when one of them is this near at its end (recover's "a hostile came close again": 5). */
export const CLOSE_AGAIN = 5;
/** The stand lasts at most this long; then the reflexes read the place again. */
export const KIN_STAND_MS = 20_000;

/**
 * The switches for measuring (docs/phases/12r.md): `stand` the stand after a failed flight; `rodsKin` the blaze rods' care
 * left out of the flight's health (reflexes.ts fleeAt) in the stand kit with only the kin near (rodsCareOff).
 * 15m (docs/phases/15m.md): `shutIn`, the stand in a shut-in break-off where no flight, wall or climb is left (shutInStand);
 * off: the line's pillar under their blows, then the walls or the flight.
 */
export const kinKnobs = { stand: true, rodsKin: true, shutIn: true };

/**
 * 12r (z11j-s4 at -48 s: health 9.9 after the fall, one zombie 4 off, "health 9/20 with zombie 4 blocks away": a flight, not
 * the defend): the blaze rods' care (reflexes.ts fleeAt, 4 more: 5j's fights at a blaze spawner, the rods lost dying at
 * health 9 among blazes and wither skeletons) is for those fights; in the stand kit with the hostiles within 8 all of the
 * kin (pure) it is left out: the flight's health is the line's 8 there (12 with two of them near).
 */
export function rodsCareOff(kit: boolean, near: ReadonlyArray<{ name: string }>): boolean {
  return kinKnobs.rodsKin && kit && near.length > 0 && near.every((e) => STAND_KIN.has(e.name));
}

/** The gear the stand asks (pure, careGearOf's read: worn-out pieces left out): KIT_ARMOUR points worn, a shield, a stone sword or better. */
export function standKit(gear: { weapon: string | null; armour: number; shield: boolean }): boolean {
  return gear.weapon !== null && STAND_KIT_SWORDS.has(gear.weapon) && gear.armour >= KIT_ARMOUR && gear.shield;
}

/** A flight's end as the stand reads it (pure): whether it failed (a blow of the kin taken in it, or one of them within CLOSE_AGAIN at its end). */
export function flightFailed(r: { kinBlows: number; closestKin: number | null }): boolean {
  return r.kinBlows > 0 || (r.closestKin !== null && r.closestKin <= CLOSE_AGAIN);
}

/**
 * The kin to stand against now (pure), or null: `kit` the stand kit; `hostiles` within 16, nearest first; `canHurt`
 * whether one can reach the bot soon (in sight or in reach); `shooter` whether one is a shooter that sees the bot;
 * `failedAt` when the last flight from them failed (null: none did), `now`. Creepers are none of it (their own rules).
 */
export function kinToStand(s: { kit: boolean; hostiles: ReadonlyArray<EntityInfo>; canHurt: (e: EntityInfo) => boolean; shooter: (e: EntityInfo) => boolean; failedAt: number | null; now: number }): { target: EntityInfo; kin: number } | null {
  if (!kinKnobs.stand || !s.kit || s.failedAt === null || s.now - s.failedAt > FAILED_FLIGHT_MS) return null;
  const able = s.hostiles.filter((e) => e.name !== "creeper" && e.name !== "ender_dragon" && (s.canHurt(e) || s.shooter(e)));
  if (able.some((e) => s.shooter(e) && e.distance <= SHOOTER_SIGHT)) return null;
  const near = able.filter((e) => e.distance <= KIN_NEAR);
  if (near.length === 0 || near.some((e) => !STAND_KIN.has(e.name))) return null;
  if (near.length > KIN_STAND_UP_TO) return null;
  if (near.filter((e) => e.distance <= KIN_AT_HAND).length > KIN_AT_HAND_UP_TO) return null;
  const target = near[0];
  return target.distance <= KIN_FROM ? { target, kin: near.length } : null;
}

/**
 * 15m (z15h-s10, line 20e3637f, 268.4 min, "slain by Zombie" at (14532, 40, 15315), docs/phases/15m.md): full iron, a shield, a
 * stone sword just made, 38 cobblestone and 39 andesite carried, health 11 in a pocket of 50 cells below ground, two zombies 1.2
 * off. The break-off read "no way out through the terrain", the walls held by a zombie, and took the pillar ("3 up, out of their
 * reach, the floor beside it 1 over its own"): its first block went in, a zombie jumped onto that block beside the bot (7h's
 * measure: a pillar 1 high is no height to them) and struck it off in its second jump; that jump and three more were refused,
 * the zombies' boxes in the bot's column (7h's own finding in a stair: "the zombie at the level of the first block walks into
 * the column"): 8 s of it, 8 blows with the shield down, 10.9 to 1.9; then the walls "cannot close", dead. The stand by the
 * shield rule (12r's drill: two zombies at hand at health 7, 6 of 6 alive, both killed) was never asked: it waits for a flight
 * that failed, and a shut-in place has none to make.
 *
 * So, in a shut-in break-off (reflexes.ts: the walls cannot close or a mob holds a cell of theirs), in the stand kit with only
 * the kin about (kinToStand's counts, the shut-in taken as the failed flight: there is nowhere to run), pure:
 * - `way` "pillar" with one of them at hand (within KIN_AT_HAND): "now", the stand instead of a climb under their blows;
 * - `way` "pillar" with none at hand yet and no walls that close: "if_no_pillar", the climb first (it is up before they come),
 *   the stand where it did not get up (the line: the flight that has nowhere to go);
 * - no `way` and no walls that close: "now" (the line: that flight);
 * - else null: the one-wide passage's back-off (7h's "back"), the walls where they close, the line as it was.
 */
export function shutInStand(s: { kit: boolean; hostiles: ReadonlyArray<EntityInfo>; canHurt: (e: EntityInfo) => boolean; shooter: (e: EntityInfo) => boolean; now: number; way: "back" | "pillar" | null; wallsClose: boolean }): { stand: "now" | "if_no_pillar"; target: EntityInfo; kin: number } | null {
  if (!kinKnobs.shutIn || s.way === "back") return null;
  const kin = kinToStand({ kit: s.kit, hostiles: s.hostiles, canHurt: s.canHurt, shooter: s.shooter, failedAt: s.now, now: s.now });
  if (!kin) return null;
  if (s.way === "pillar" && kin.target.distance <= KIN_AT_HAND) return { stand: "now", ...kin };
  if (s.wallsClose) return null;
  return { stand: s.way === "pillar" ? "if_no_pillar" : "now", ...kin };
}

/**
 * The stand (12r): the sword in hand, the shield in the off hand; the kin at hand (within STALL_REACH) fought by the shield
 * rule, the one in reach first, each to its end (off a deadly edge first, the rim's guard after each swing at hand, as
 * defend's); with none at hand, the nearest within KIN_FROM met facing it, the shield up, no step toward it; ended when
 * none is within KIN_FROM or `ms` is up. A deliberate stand (hurtStanding.ts): no reaction is cut for standing in it.
 */
export async function standAgainstKin(ctx: ActionContext, ms = KIN_STAND_MS): Promise<string> {
  return standingOnPurpose(ctx.bot, "the stand against the kin", () => stand(ctx, ms));
}

function kinAbout(bot: Bot, within: number): EntityInfo[] {
  // 12m: only the mobs the bot knows of (mobKnown.ts: seen, heard with an open line, a hit): none faced through a wall.
  return knownHostiles(bot, within).filter((e) => {
    if (!STAND_KIN.has(e.name)) return false;
    const entity = bot.entities[e.id];
    return !!entity && !deathOf(bot, e.id) && !isDead(bot, entity);
  });
}

async function stand(ctx: ActionContext, ms: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  const weapon = chooseWeapon(bot);
  const item = weapon ? bot.inventory.items().find((i) => i.name === weapon) : undefined;
  if (item && bot.heldItem?.name !== weapon) await bot.equip(item, "hand").catch(() => undefined);
  if (carriesShield(bot) && !shieldInOffHand(bot)) await readyShield(bot).catch(() => false);
  const killed: string[] = [];
  let rounds = 0;
  let raised = false;
  let backs = "";
  const lower = (): void => {
    if (raised) bot.deactivateItem();
    raised = false;
  };
  let end = "none within 8 any more";
  try {
    for (;;) {
      if (Date.now() - t0 >= ms) {
        end = `${Math.round(ms / 1000)} s up`;
        break;
      }
      const atHand = kinAbout(bot, STALL_REACH);
      const inReach = atHand.find((e) => {
        const entity = bot.entities[e.id];
        return !!entity && entityInReach(bot, entity).ok;
      });
      if (inReach) {
        lower();
        if (rounds === 0) {
          const back = await stepBackFromEdge(ctx, inReach.position);
          if (back) backs = `; ${back}`;
        }
        const at = Date.now();
        // One fight with it to its end (dead, out of reach 2 s, the stand's time): the zombie kind's window and its quiet count
        // (shield.ts plainWindow, 3 s) are the fight's own state; fought in 2.5 s slices, as stuckFight.ts does, they began
        // anew each slice and the window seldom opened (the first A/B: 8 rounds at hand, none killed in 20 s).
        const r = await fightMeleeWithShield(ctx, inReach.id, weapon, Math.max(500, ms - (Date.now() - t0)), undefined, { rimGuard: () => guardTheRim(ctx, { weapon }) });
        rounds += 1;
        if (r.killed) killed.push(inReach.name);
        if (Date.now() - at < 100) await sleep(ctx, 100);
        continue;
      }
      const coming = kinAbout(bot, KIN_FROM)[0];
      if (!coming) break;
      const mob = bot.entities[coming.id];
      if (!mob) break;
      // Not in reach yet: facing it, the shield up (its blow lands on the shield), no step toward it (as 7l's standAgainst).
      await bot.lookAt(mob.position.offset(0, (mob.height ?? 1.8) * 0.85, 0), true).catch(() => undefined);
      if (shieldInOffHand(bot) && !raised) {
        bot.activateItem(true);
        raised = true;
      }
      await sleep(ctx, 50);
    }
  } finally {
    lower();
  }
  return `stood against them with ${weapon ?? "no weapon"}${carriesShield(bot) ? " and the shield" : ""}, ${rounds} round${rounds === 1 ? "" : "s"} at hand: ${killed.length ? `killed ${killed.join(" and ")}` : "killed none"}${backs}; ${end}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
}
