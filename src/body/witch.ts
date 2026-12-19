// Round 8i, the death of z2g-s3 (2026-11-23, 53.6 min, the line adf8349, "EvalBot was killed by Witch using magic"): at
// night at the surface in full gear (a golden helmet over iron, a shield, a stone sword), health 20, food 20, gathering
// food. A zombie came to hand and a witch's poison landed: the defend was cut ("health 20/20", the poison counted as
// lost, 7j), and the low-health flight ran from the zombie 38 blocks in its 12 s, the witch after it; then `recover`
// held the bot still 11 s, the witch coming to 8 off in its sight, to heal while the poison took 1 every 1.25 s. A
// harming potion (8.7 to 5.7), the poison to 3.8, a second one: dead. No reflex knew a witch: it was a plain mob 8
// off, and the rest was ended by one 5 off only.
//
// Vanilla's witch (a ranged attack every 60 ticks within 10, at its own speed): 26 health; it takes a player it sees within 16 (its follow
// range) as its target, walks at it until within 10 and seen, and throws every 3 s while it sees it: slowness at one 8
// or more off, else poison while the player has 8 or more and none, else harming (rarely weakness within 3). Hurt, it
// drinks healing now and then (1.6 s with no throw and no step); with its target beyond 11 it drinks swiftness first.
// No armour and no shield stops a splash. Measured on the server (witch8i.itest "range", a witch that cannot walk): its
// potions land 1.3 to 1.7 from the bot at 8 off, 2.6 to 4 at 10, 5 to 5.6 at 12 (the splash's edge: slowness and a
// little poison still), 6.4 to 9.6 at 14 and 16 (nothing reached the bot); one throw every 3.75 s at every distance.
//
// What a player does: a witch is killed, with the health for it (a stone sword's six blows; hit, it stops to drink, and
// drinking it throws nothing): the fight probe (witch8i.itest, fightWitch below) killed one from 12 off in 5.2 to 5.8 s,
// 6 or 7 swings, no potion landing, 4 of 4. Hurt, or against two, out of its sight: at night at the surface down a
// shaft with a block over the head (the owner's night rule, the work below; nightBelow.ts), else the flight, which goes
// on while one sees the bot within 18 and rests only out of its sight. The owner's flee-first rule for groups is not
// touched: a dangerous group is run from before any of this (the tick's order), and a witch makes no group by itself.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { chooseWeapon } from "./combat";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { enterFight } from "./fightEdge";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import { nearbyEntities, type EntityInfo } from "./observe";
import { poisonToCome } from "./poison";
import { holdAtRim } from "./rimGuard";
import { simpleJumpsOnly } from "./jumps";
import { strike } from "./shield";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";
import { WITCH_CLEAR, WITCH_SIGHT, chaseWitch } from "./witchWays";

// WITCH_SIGHT and WITCH_CLEAR live in witchWays.ts since 9e (nav.ts reads them there, without this file's imports).
export { WITCH_CLEAR, WITCH_SIGHT } from "./witchWays";
/** The fight's few seconds: the poison that comes within them is counted at its start (poison.ts poisonToCome). */
export const WITCH_FIGHT_SPAN_MS = 6000;
/**
 * The health, less what the poison takes within the fight's span, from which a witch is gone at and killed: with one
 * harming (6 at the bot's feet) and the poison's few the fight leaves the bot above the floor.
 */
export const WITCH_FIGHT_FROM = 14;
/** The fight at a witch gives way below this health (one harming from 7 leaves 1). */
export const WITCH_FIGHT_FLOOR = 7;
/** Weapons that kill a witch within the fight's few seconds (5 or more a blow): not the wooden or golden sword, not a hand. */
export const WITCH_WEAPONS: ReadonlySet<string> = new Set([
  "stone_sword", "copper_sword", "iron_sword", "diamond_sword", "netherite_sword",
  "stone_axe", "copper_axe", "iron_axe", "diamond_axe", "netherite_axe"
]);
/** The fight at a witch, at most this long (26 health, a stone sword's 5 a blow, its healing between). */
export const WITCH_FIGHT_MS = 20000;
/** A flight from a witch in sight, at most this long (the plain flight's 12 s ended 8 off one; it drinks swiftness after one beyond 11). */
export const WITCH_FLIGHT_MS = 20000;
/** Another hostile this near that strikes (not a plain one, which the fight leaves behind or the defend takes) makes no lone witch. */
const OTHERS_WITHIN = 10;
/** A plain mob this near is at hand: the defend's first, then the witch. */
const AT_HAND = 3.5;
const WITCH_EYES = 1.62;
const BOT_EYES = 1.62;

/** The 8i rules on (a switch for measuring them against the line: WITCH8I_RULES=off). */
export const witchKnobs = {
  on: (process.env.WITCH8I_RULES ?? "on").trim().toLowerCase() !== "off",
  fight: (process.env.WITCH8I_FIGHT ?? "on").trim().toLowerCase() !== "off",
  /** At night at the surface, away by a shaft down and a block over the head (nightBelow.ts goBelow), else by the flight. */
  below: (process.env.WITCH8I_AWAY ?? "below").trim().toLowerCase() !== "flight",
  /**
   * 10r, the owner's word (2026-11-26, on the round's numbers: "Yes, fight at once when near"): a witch already within
   * WITCH_CLOSE and in the sword's reach of a bot in the full kit (closeFightGear) is fought at once, with no other hostile
   * within 10 and the health for 8i's fight; farther off it is walked round as 9e's. Measured (10r): 13 of 13 fights begun
   * at hand ended at health 20 with no potion thrown, the witch dead in 2.3 to 3.2 s; walking round the same witch, 7 of 20
   * poisoned, one dead. WITCH10R_CLOSE=off: 9e's walk round (for measuring).
   */
  closeFight: (process.env.WITCH10R_CLOSE ?? "on").trim().toLowerCase() !== "off"
};
/** 10r: a witch this near (and in the sword's reach) is at hand: the close fight (witchKnobs.closeFight). */
export const WITCH_CLOSE = 3;
/** 10r: the close fight's kit: the armour points worn (the full iron kit's 15, worn-out pieces not counted), a shield, and one of these. */
export const WITCH_CLOSE_ARMOUR = 15;
export const WITCH_CLOSE_SWORDS: ReadonlySet<string> = new Set(["iron_sword", "diamond_sword", "netherite_sword"]);

/** 10r: whether the gear is the close fight's kit (pure; caution.ts careGearOf's read): 15 armour points or more, a shield, an iron sword or better. */
export function closeFightGear(gear: { weapon: string | null; armour: number; shield: boolean }): boolean {
  return gear.armour >= WITCH_CLOSE_ARMOUR && gear.shield && gear.weapon !== null && WITCH_CLOSE_SWORDS.has(gear.weapon);
}
/** The witch kind: no flight before the shaft for it (nightBelow.ts goBelow's `unled`). */
export const WITCHES: ReadonlySet<string> = new Set(["witch"]);
/** A poison counts as a witch's while one was about this recently (its splash lasts up to 45 s). */
export const WITCH_LATELY_MS = 60000;

/** When each bot last had a witch about (witchesAbout), for witchPoisonToCome. */
const witchSeenAt = new WeakMap<object, number>();

/**
 * 8i: the poison's net still to come (poison.ts poisonToCome with the regeneration) when the bot is poisoned and a witch
 * was about within WITCH_LATELY_MS; 0 else. The meals and the rests for a witch's poison read this, so that other
 * poisons (a bogged's arrow, a cave spider's bite) keep the line's rules.
 */
export function witchPoisonToCome(bot: Bot, now = Date.now()): number {
  const seen = witchSeenAt.get(bot);
  if (seen === undefined || now - seen > WITCH_LATELY_MS) return 0;
  return poisonToCome(bot, now, Infinity, true);
}

/**
 * 9e: whether the bot is poisoned with a witch about within WITCH_LATELY_MS (a witch's poison by witchPoisonToCome's
 * rule, at any health: its net reads 0 at 1, where the poison takes no more but nothing heals either).
 */
export function witchPoisoned(bot: Bot, now = Date.now()): boolean {
  const seen = witchSeenAt.get(bot);
  if (seen === undefined || now - seen > WITCH_LATELY_MS) return false;
  const id = bot.registry?.effectsByName?.Poison?.id;
  return id !== undefined && !!(bot.entity?.effects as unknown as Record<number, unknown> | undefined)?.[id];
}

/** Whether the witch's eyes see the bot's (the game's line of sight: blocks only), as the client has the blocks. */
export function witchSees(bot: Bot, witch: Pick<Entity, "position">): boolean {
  if (!bot.entity || !witch.position) return false;
  const from = witch.position.offset(0, WITCH_EYES, 0);
  const eyes = bot.entity.position.offset(0, BOT_EYES, 0);
  const d = from.distanceTo(eyes);
  if (d < 0.5) return true;
  try {
    return !bot.world.raycast(from, eyes.minus(from).normalize(), d);
  } catch {
    return true;
  }
}

/** The witches about the bot within `within`, nearest first, each with whether it sees the bot. */
export function witchesAbout(bot: Bot, within = WITCH_CLEAR): Array<EntityInfo & { seen: boolean }> {
  const found = nearbyEntities(bot, { kind: "hostile", maxDistance: within, name: "witch" });
  if (found.length > 0) witchSeenAt.set(bot, Date.now());
  return found.map((e) => {
    const entity = bot.entities[e.id];
    return { ...e, seen: !!entity && !isDead(bot, entity) && witchSees(bot, entity) };
  });
}

/** A witch throwing at the bot: one in sight within its sight (16), nearest first; null when none. */
export function witchThrowing(bot: Bot): (EntityInfo & { seen: boolean }) | null {
  if (!witchKnobs.on) return null;
  return witchesAbout(bot, WITCH_SIGHT).find((w) => w.seen) ?? null;
}

/** 8i: whether a flight still has this witch to run from: within WITCH_CLEAR and in its sight (pure on the read). */
export function witchStillThrows(w: { name: string; distance: number }, sees: boolean): boolean {
  return witchKnobs.on && w.name === "witch" && w.distance <= WITCH_CLEAR && sees;
}

export interface WitchState {
  /** The witches within WITCH_CLEAR, nearest first, each with whether it sees the bot. */
  witches: ReadonlyArray<{ id: number; distance: number; seen: boolean }>;
  /** The other hostiles within 10 that can hurt the bot, nearest first, with the shield's kind (shield.ts). */
  others: ReadonlyArray<{ name: string; distance: number; kind: string }>;
  /** The health less what the poison takes within the fight's span (WITCH_FIGHT_SPAN_MS). */
  health: number;
  /** The fights' weapon (chooseWeapon), or null. */
  weapon: string | null;
  /** 9e: the owner's rule on (witches walked round where that can be); absent, 8i's answer. */
  round?: boolean;
  /** 9e: a way round it the bot can walk (reflexes.ts witchWayRound: a cell out of its sight, not reached past it). */
  wayRound?: boolean;
  /** 9e: the flights from this witch within WITCH_FLIGHTS_MS (a way round that did not shake it). */
  fledFromIt?: number;
  /** 10r (witchKnobs.closeFight): the witch within WITCH_CLOSE and in reach, the bot in the full kit, no other hostile within 10: the fight at once. */
  close?: boolean;
}

export type WitchAnswer = { answer: "fight"; id: number; why: string } | { answer: "away"; why: string };

/**
 * What a witch that throws at the bot calls for (pure, for the tests), null when none throws (none in sight within
 * WITCH_SIGHT). "fight": one witch, a weapon that kills it within the fight (WITCH_WEAPONS), the health (less what the
 * poison takes within the fight's span) WITCH_FIGHT_FROM or more, no other mob that strikes within 10 and none at hand
 * (one at hand is the defend's first): it is gone at and killed. "away" else: out of its throw and its sight.
 */
export function witchAnswer(s: WitchState, options: { fight?: boolean } = {}): WitchAnswer | null {
  const throwing = s.witches.filter((w) => w.seen && w.distance <= WITCH_SIGHT);
  if (throwing.length === 0) return null;
  const first = throwing[0];
  const what = `${throwing.length > 1 ? `${throwing.length} witches, the nearest` : "a witch"} ${first.distance} blocks away in sight`;
  const health = Math.round(s.health * 10) / 10;
  if (options.fight === false) return { answer: "away", why: `${what}: out of its throw and its sight` };
  if (s.witches.length > 1) return { answer: "away", why: `${what}: two throw more than the fight outlasts, out of their throw and their sight` };
  if (!s.weapon || !WITCH_WEAPONS.has(s.weapon)) return { answer: "away", why: `${what}: ${s.weapon ? `a ${s.weapon} kills it too slowly` : "no weapon"}, out of its throw and its sight` };
  if (s.health < WITCH_FIGHT_FROM) return { answer: "away", why: `${what}: health ${health} (less the poison's next ${WITCH_FIGHT_SPAN_MS / 1000} s), under the ${WITCH_FIGHT_FROM} its fight needs, out of its throw and its sight` };
  const striker = s.others.find((o) => o.kind !== "plain" && o.distance <= OTHERS_WITHIN);
  if (striker) return { answer: "away", why: `${what}, ${striker.name} ${striker.distance} blocks away: out of their reach and its sight` };
  const atHand = s.others.find((o) => o.distance <= AT_HAND);
  if (atHand) return null;
  // 9e, the owner's word: walked round where it can be. The fight only where no way round is left: cornered, the way
  // shut or the witch between the bot and the one way out (wayRound false), or where going round has not shaken it
  // (WITCH_FLIGHTS_TO_FIGHT flights from it lately: it follows what it sees, round corners too).
  if (s.round && s.wayRound === true && (s.fledFromIt ?? 0) < WITCH_FLIGHTS_TO_FIGHT && !s.close) {
    return { answer: "away", why: `${what}: a way round it out of its throw and its sight, walked round, not fought` };
  }
  const because = !s.round ? "" : s.close ? ", at hand and the bot in the full kit" : s.wayRound === false ? ", no way round it" : `, ${s.fledFromIt ?? 0} flights from it did not shake it`;
  return { answer: "fight", id: first.id, why: `${what}${because}: gone at and killed (26 health, no shield or armour stops its potions)` };
}

/** 9e: the flights from one witch lately that bring the fight where a way round is left (the way round did not shake it). */
export const WITCH_FLIGHTS_TO_FIGHT = 2;
/** 9e: what counts as lately for those flights. */
export const WITCH_FLIGHTS_MS = 90000;

/** The witch fight's chase: a goal within this of it, set again whenever it moved this far (knocked back by a blow). */
const CLOSE_TO = 1;
/** A full swing of a sword (its attack speed 1.6: 12.5 ticks); an axe's is slower (combat.ts's 1100). */
const SWORD_SWING_MS = 650;
const AXE_SWING_MS = 1100;

/** The fight's moves (combat.ts fightingMovements): no digging, no blocks, no drop over 2; 10c: the simple jumps only (jumps.ts). */
function closeMovements(usual: Movements): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  m.canDig = false;
  m.allow1by1towers = false;
  simpleJumpsOnly(m, usual);
  m.allowSprinting = true;
  m.maxDropDown = 2;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  return m;
}

/**
 * 8i: at the witch: the best weapon in hand, the chase close in (a goal within CLOSE_TO of it, set again whenever it
 * moved, as a player keeps walking into a mob it hits), a full swing whenever it is in reach; until it is dead, the
 * health under `floor`, a second witch in sight, or `ms`. Not mc.attack's chase: its goal within 2, set once and
 * followed only when the mob moved 2 from it, left the bot 3.8 to 4.1 off a witch knocked back by each blow, out of the
 * sword's reach (witch8i.itest's fight probe: 7 swings in 16 s, the witch drinking itself back up four times).
 */
export async function fightWitch(ctx: ActionContext, id: number, ms = WITCH_FIGHT_MS, floor = WITCH_FIGHT_FLOOR): Promise<string> {
  const { bot } = ctx;
  const witch = bot.entities[id];
  if (!witch || isDead(bot, witch)) return "the witch is gone";
  const from = bot.health;
  const t0 = Date.now();
  const weapon = chooseWeapon(bot);
  const pause = weapon?.endsWith("_axe") ? AXE_SWING_MS : SWORD_SWING_MS;
  let swings = 0;
  const end = (what: string): string => `${what} in ${((Date.now() - t0) / 1000).toFixed(1)} s (${swings} swings), health ${Math.round(from)} to ${Math.round(bot.health)}`;
  return ctx.hand.run(async () => {
    if (weapon) await equipUnlocked(ctx, weapon).catch(() => undefined);
    const usual = bot.pathfinder.movements;
    bot.pathfinder.setMovements(closeMovements(usual));
    // 9e: the walks' cost of its sight is no rule for the chase at it.
    const leaveChase = chaseWitch(bot);
    ctx.activity.fighting = true;
    const leaveFight = enterFight(bot);
    const atRim = (): void => void holdAtRim(bot);
    bot.on("physicsTick", atRim);
    let goalAt: Vec3 | null = null;
    let lastSwing = 0;
    try {
      for (;;) {
        throwIfAborted(ctx);
        const mob = bot.entities[id];
        if (!mob || isDead(bot, mob) || deathOf(bot, id)) return end("killed the witch");
        if (mob.isValid === false) return end("the witch is gone");
        if (Date.now() - t0 > ms) return end("the witch still alive");
        if (bot.health < floor) return end(`the witch fight stopped: health ${Math.round(bot.health * 10) / 10}, under ${floor}`);
        if (witchesAbout(bot, WITCH_SIGHT).filter((w) => w.seen).length > 1) return end("the witch fight stopped: a second witch in sight");
        if (mob.position.distanceTo(bot.entity.position) > WITCH_CLEAR) return end("the witch went off");
        if (!goalAt || mob.position.distanceTo(goalAt) > CLOSE_TO) {
          goalAt = mob.position.clone();
          bot.pathfinder.setGoal(new goals.GoalFollow(mob, CLOSE_TO), true);
        }
        const reach = entityInReach(bot, mob);
        if (reach.ok && Date.now() - lastSwing >= pause) {
          if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon).catch(() => undefined);
          await bot.lookAt(reach.point, true);
          if (strike(bot, mob)) {
            lastSwing = Date.now();
            swings += 1;
          }
        }
        await sleep(ctx, 50);
      }
    } finally {
      leaveChase();
      bot.removeListener("physicsTick", atRim);
      leaveFight();
      ctx.activity.fighting = false;
      stopNavigation(bot);
      bot.pathfinder.setMovements(usual);
    }
  });
}
