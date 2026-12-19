// Round 22e, part two (docs/phases/22e.md), the owner's word of 2026-12-07 after z22e (full iron at a zombie spawner: the defend
// cut at 12 for the low mark, the flight, the dig-in and the walls failed one after the other, 9 s standing without the shield,
// dead), translated: "Such flight reflexes should be a little more dynamic: flee only if staying there would be deadly, but
// measured very cautiously, with a large buffer. If, say, it is fighting a zombie and falls under 12 health, it should not simply
// flee but finish the zombie. With up to 3 it is probably also better to fight: fleeing can sometimes be more dangerous than
// fighting briefly and healing afterwards. But it should really do this only when it is fitting and no further mobs are near ...
// If in doubt, keep everything as before and, e.g., wall in when critical."
//
// So (`fightOnKnobs.on`, FIGHTON22E=off for the line): in a melee fight already under way (a melee reaction now or within
// FIGHT_ON_GAP_MS, or the program's fight), the low mark (reflexes.ts fleeAt: 8, 12 with two or more within 8) is lowered to what
// the fight needs (fightOnRead's `need`) when all of these hold, and only then:
// - one to FIGHT_ON_MOST foes known within FIGHT_ON_NEAR, every one of FIGHT_ON_KINDS (the zombie's kind and the spider: the
//   kinds with measured melee rules, 7s, 7r, 8p, husk1; not the drowned, whose rule is the flight, 6d; not the cave spider, whose
//   poison is not in the sums; nothing of the Nether or the End);
// - nothing else known within FIGHT_ON_CLEAR, no shooter seeing the bot, no known spawner still spawning within its reach (more
//   are coming: z22e's dungeon);
// - a sword of SWORD_DAMAGE and a shield carried, not burning, no poison or Wither to come, not in water;
// - the health at least `need`: the fight's cost by the estimate below and FIGHT_ON_LEFT more.
// Otherwise fleeAt as before: the flight, the pillar, the walls with a roof (21b's heal first), the heal after.
//
// The estimate (fightCost; plainCrowd.ts crowdFightCost's model, generalised to the kinds): the foes killed one at a time, the
// quickest first, each at its kind's full health (but the one being fought: the credit below) in ceil(health / the sword's hit after its
// armour) full strikes, one a FIGHT_ON_STRIKE_S (below); every foe still alive swings once a BLOW_S through the whole fight at
// the difficulty (spiderPair.ts scaledHit) through the bot's armour (afterArmour; no toughness, no enchantment counted); then the
// shield rule's share left (SHIELD_LEFT, a third: 7s's drill, plainCrowd.ts's header). Against what was measured that is the
// "large buffer": 8p's server test (docs/phases/8p.md section 7, full iron and an iron sword on easy, fought one at a time) lost
// 1.1 to 1.2 with two or three zombies at hand behind the shield and 1.1 to 2.3 without it; the estimate for three is 9 there
// (3.9 times the worst without the shield, 7.5 times the worst with it), and the fight must still end with FIGHT_ON_LEFT left.
// In full iron with an iron sword on easy that is 5.5 for one zombie, 8.5 for two, 13 for three (the line's cut at 8 and 12):
// one zombie is finished from the low mark down to 5.5, two from 12 to 8.5, three never. On normal 5.8, 9.5 and 15; in diamond
// on normal three need 10.2.
//
// The fight's progress (22e's drill, three zombies at 11 on easy, at the first pace below: on with need 9.6, two blows in 2.4 s
// to 8.8, under the need with all three still alive, cut, and a third blow in the flight: lowest 7.6 where the line ran at 11
// with none; the estimate it read had the fight end at 5.4): each read counts the whole fight from full health, so a fight it
// starts is cut in its first seconds by the blows its own estimate counts. So the foe being fought is credited the strikes the
// bot has had time for since the fight under way began or the last change in the number of foes at hand (a kill, one more), one a
// FIGHT_ON_STRIKE_S (the defend's measured pace with the shield between: 4 strikes in 3.7 s), at most its strikes less one (never
// counted dead): the estimate of what is left of the fight, not of the whole again. A fight that goes worse than the estimate (no
// kill while the credit is at its most) is cut as before once the health falls under what is left.
//
// The pace (22e's drill, fighton3): the estimate first counted the strikes at the sword's cooldown (plainCrowd.ts STRIKE_S, 0.625
// s), and three zombies at 11 on easy were on with need 9.6 (5.6 by it). The defend strikes slower with the shield between its
// swings: 3 strikes in 2.9 s, 4 in 3.9 s, 4 in 3.6 s, 4 in 3.7 s. Two of the three reps lost 4.5 on the first zombie alone (four
// blows in 3.7 s, all three swinging), were cut at 6.5 by what was left (6.8 for two) and took a fifth blow in the flight: lowest
// 5.4, where the line ran at 11 with none. So the strikes are counted at that measured pace, one a second (FIGHT_ON_STRIKE_S),
// the estimate's and the credit's alike: three at 11 on easy in iron need 13 and keep the line's flight; one and two fight on.
//
// The credit's restart read at once (round 22e9, docs/phases/22e9.md; 22e7's open point 5): the restart above came only with the
// next mark, and only a tick with a melee reaction current marks. The read that opens the next defend just after a kill comes
// before that (the defend that killed has ended, the next not begun), so it credited the fresh foe with the dead one's strikes
// (22e7's drill, 19c's `held`, rep 3: one zombie at 7.9 in 19c's kit, a stone sword and an iron chestplate, read "need 4.7" with 4
// strikes credited; with none its need is 7.4). Where that decides (the health between the two needs), the defend opens under
// the fresh foes' need and is cut at its first tick, when the mark restarts the credit: this round's drill (fightOn22e.itest.ts
// `kill3`, `kill2`) opened it in 16 of 16 line reps, cut 0.2 s later, the flight 0.7 s after the fix's. So
// (`fightOnKnobs.freshCredit`, FRESHCREDIT22E9=off for the line) no credit while the foes at hand differ in number from the last
// mark's (markFight's own count, read again): the restart is what this header said it was, read where the credit is read.
//
// Round 24a2 (docs/phases/24a2.md; 24a's open point 2, taken with its recommendation by the owner's standing word): z24f (main
// 0fa94fb2, 2026-12-08, hard, vanilla perception) at 896.5 s, the first night at the surface, a leather helmet and nothing else
// worn, a stone sword, no shield: the defend started on a zombie 2.2 off at 20/20 (a second one heard 5 east). Every rule there
// let it start (one at hand, full health; two zombies weigh 2 at night, under the group's 3 at full health). On hard the zombie's
// blow is 4.5 (4.2 to 4.5 through the helmet), and a stone sword needs 5 full strikes for it (20 health, 2 armour); three blows in
// the defend's 2.75 s (20 to 10.9 with the healing between), the low mark's cut at 11 with the zombie alive, the group's flight
// with a blow on its first step (to 7.5), and that zombie after the bot for 90 s until it killed it. The owner's rules there: more
// careful at night at the surface by the armour worn (6p), never stand without a shield where a fight is allowed (22e), flee first.
// So (`fightOnKnobs.nightBare`, NIGHTBARE24A2=off for the line): at night at the surface (caution.ts nightAtSurface), no shield
// carried, no armour piece worn but a helmet, the defend's foe of the zombie's kind (NIGHT_BARE_KINDS): the fight's cost as
// fightCost counts it with no shield (every blow lands: no SHIELD_LEFT; the strikes at the measured pace, FIGHT_ON_STRIKE_S),
// and where the health less that cost is under the low mark (reflexes.ts fleeAt), no defend: the group's flight (22e's away)
// instead. z24f: 5 strikes, 5 blows of 4.46, 22.3: nothing left, under 14. By day, with a shield, with a chestplate, leggings or
// boots, against any other kind, or with no sword the estimate knows: the line (the defend). On easy a stone or an iron sword
// still flees (12.4 and 9.9 against 20, under 12); a diamond sword at full health with one zombie near fights (7.4, 12.6 left).
import type { Bot } from "mineflayer";
import { shooterSeeing } from "./climbRule";
import { chooseWeapon } from "./combat";
import { difficultyOf } from "./difficulty";
import { armourPoints, wornNow } from "./gearDanger";
import { knownHostiles } from "./mobKnown";
import { BLOW_S, SWORD_DAMAGE } from "./plainCrowd";
import { poisonToCome } from "./poison";
import { carriesShield } from "./shield";
import { afterArmour, scaledHit } from "./spiderPair";
import { inSpawnerReach } from "./spawners";
import { onFire } from "./threats";

/** 22e part two: each off is the line (FIGHTON22E=off). */
export const fightOnKnobs = {
  on: (process.env.FIGHTON22E ?? "on").trim().toLowerCase() !== "off",
  /** 22e9: no credit while the foes at hand differ in number from the last mark's (FRESHCREDIT22E9=off: the line, the stale credit). */
  freshCredit: (process.env.FRESHCREDIT22E9 ?? "on").trim().toLowerCase() !== "off",
  /**
   * 24a2: at night at the surface with no shield and no armour but a helmet, no defend against a zombie whose cost leaves less
   * than fleeAt; the group's flight instead (NIGHTBARE24A2=off: the line, the defend).
   */
  nightBare: (process.env.NIGHTBARE24A2 ?? "on").trim().toLowerCase() !== "off"
};

/** The kinds a fight goes on with at low health: their health, their attack (before the difficulty) and their armour (vanilla 1.21). */
export const FIGHT_ON_KINDS: Readonly<Record<string, { health: number; attack: number; armour: number }>> = {
  zombie: { health: 20, attack: 3, armour: 2 },
  husk: { health: 20, attack: 3, armour: 2 },
  zombie_villager: { health: 20, attack: 3, armour: 2 },
  spider: { health: 16, attack: 2, armour: 0 }
};
/** At most this many foes (the owner's "up to 3"). */
export const FIGHT_ON_MOST = 3;
/** The foes are the hostiles known this near (reflexes.ts ATTACKER_RANGE, fleeAt's own count). */
export const FIGHT_ON_NEAR = 8;
/** Nothing else known this near (reflexes.ts FLEE_DISTANCE, the group read's reach). */
export const FIGHT_ON_CLEAR = 16;
/** The health the fight must leave by the estimate (two hearts over the cost, which itself is a multiple of the measured). */
export const FIGHT_ON_LEFT = 4;
/** The share of the blows the shield rule lets through (7s's drill: two thirds taken off; plainCrowd.ts's header). */
export const SHIELD_LEFT = 1 / 3;
/** A melee fight ended this long ago is still the one under way (the next foe of the same few comes at hand). */
export const FIGHT_ON_GAP_MS = 3000;
/**
 * The bot's pace in a fight under way, one strike a second: the defend's measured with the shield between its swings (22e's
 * drill: 3 strikes in 2.9 s, 4 in 3.9 s, 3.6 s and 3.7 s), not the sword's cooldown (plainCrowd.ts STRIKE_S, 0.625 s). The
 * estimate's fight time and the credit's.
 */
export const FIGHT_ON_STRIKE_S = 1;

export interface FightOnState {
  health: number;
  /** The hostiles known within FIGHT_ON_CLEAR, by kind and distance. */
  hostiles: ReadonlyArray<{ name: string; distance: number }>;
  /** A shooter sees the bot (climbRule.ts shooterSeeing). */
  shooterSees: boolean;
  /** A known spawner still spawning has the bot in its reach. */
  spawnerNear: boolean;
  weapon: string | null;
  shield: boolean;
  armour: number;
  difficulty: string;
  /** A melee fight under way (fightUnderWay). */
  fighting: boolean;
  /** Burning, poison or the Wither to come, in water. */
  hurting: boolean;
  /** The strikes credited to the foe being fought (fightCredit; none when absent). */
  credit?: number;
}

export type FightOnRead = { on: true; need: number; why: string } | { on: false; why: string };

/** The sword's hit on a mob of `armour` points (afterArmour's rule for mobs: no toughness). */
function hitOn(weaponHit: number, armour: number): number {
  return afterArmour(weaponHit, armour);
}

/**
 * The fight's cost (pure): the foes killed one at a time (the fewest strikes first) at full health, a strike a FIGHT_ON_STRIKE_S,
 * every one alive swinging once a BLOW_S, through `armour` at `difficulty`, the shield rule's share left (SHIELD_LEFT). `credit`: the strikes the first has had
 * already (at most its strikes less one). Null for a kind not in FIGHT_ON_KINDS or no sword of SWORD_DAMAGE.
 * 24a2 (`shield` false; docs/phases/24a2.md): no shield between the blows and the bot, every blow lands (no SHIELD_LEFT).
 */
export function fightCost(foes: readonly string[], weapon: string | null, armour: number, difficulty: string, credit = 0, shield = true): number | null {
  const hit = weapon ? SWORD_DAMAGE[weapon] : undefined;
  if (!hit) return null;
  const each: Array<{ strikes: number; blow: number }> = [];
  for (const name of foes) {
    const kind = FIGHT_ON_KINDS[name];
    if (!kind) return null;
    each.push({ strikes: Math.ceil(kind.health / hitOn(hit, kind.armour)), blow: afterArmour(scaledHit(kind.attack, difficulty), armour) });
  }
  each.sort((a, b) => a.strikes - b.strikes);
  // 22e: the strikes the foe being fought has had (the quickest first), never all of them.
  if (each.length > 0 && credit > 0) each[0].strikes = Math.max(1, each[0].strikes - Math.floor(credit));
  let cost = 0;
  for (let k = 0; k < each.length; k++) {
    const seconds = each[k].strikes * FIGHT_ON_STRIKE_S;
    for (let j = k; j < each.length; j++) cost += (seconds / BLOW_S) * each[j].blow;
  }
  return Math.round(cost * (shield ? SHIELD_LEFT : 1) * 100) / 100;
}

/**
 * 22e part two (pure): whether the low mark gives way to the fight's own need. `on` with `need` (the health the fight needs:
 * fightCost and FIGHT_ON_LEFT) only in a fight under way with one to FIGHT_ON_MOST foes of FIGHT_ON_KINDS within FIGHT_ON_NEAR,
 * nothing else within FIGHT_ON_CLEAR, no shooter seeing the bot, no spawner's reach, a sword and a shield, nothing burning or
 * poisoning, and the health at `need` or more. Else why not.
 */
export function fightOnRead(s: FightOnState, knob = fightOnKnobs.on): FightOnRead {
  if (!knob) return { on: false, why: "the knob is off" };
  if (!s.fighting) return { on: false, why: "no fight under way" };
  if (s.hurting) return { on: false, why: "burning, poisoned or in water" };
  if (!s.shield) return { on: false, why: "no shield" };
  const foes = s.hostiles.filter((e) => e.distance <= FIGHT_ON_NEAR);
  if (foes.length === 0) return { on: false, why: "no foe near" };
  if (foes.length > FIGHT_ON_MOST) return { on: false, why: `${foes.length} hostiles within ${FIGHT_ON_NEAR}` };
  const odd = foes.find((e) => !FIGHT_ON_KINDS[e.name]);
  if (odd) return { on: false, why: `a ${odd.name} among them` };
  const others = s.hostiles.length - foes.length;
  if (others > 0) return { on: false, why: `${others} more hostile${others === 1 ? "" : "s"} within ${FIGHT_ON_CLEAR}` };
  if (s.shooterSees) return { on: false, why: "a shooter sees the bot" };
  if (s.spawnerNear) return { on: false, why: "a spawner's reach: more are coming" };
  const credit = Math.max(0, Math.floor(s.credit ?? 0));
  const cost = fightCost(foes.map((e) => e.name), s.weapon, s.armour, s.difficulty, credit);
  if (cost === null) return { on: false, why: "no sword" };
  const need = Math.round((cost + FIGHT_ON_LEFT) * 10) / 10;
  if (s.health < need) return { on: false, why: `health ${Math.round(s.health * 10) / 10} under the ${need} the fight needs${credit > 0 ? ` (${credit} strike${credit === 1 ? "" : "s"} credited)` : ""}` };
  const credited = credit > 0 ? `, ${credit} strike${credit === 1 ? "" : "s"} credited` : "";
  return { on: true, need, why: `${foes.length} ${foes.map((e) => e.name).join(", ")} and nothing else near: the fight needs ${need} (${cost} by the estimate${credited}, ${FIGHT_ON_LEFT} left)` };
}

/** A melee fight under way, per bot (reflexes.ts marks it each tick): its last mark, the foes at hand then, since when that many. */
interface FightMark {
  at: number;
  foes: number;
  since: number;
}
const fights = new WeakMap<Bot, FightMark>();

/** The foes of FIGHT_ON_KINDS known within FIGHT_ON_NEAR (the count whose change restarts the credit). */
function foesAtHand(bot: Bot): number {
  return knownHostiles(bot, FIGHT_ON_NEAR).filter((e) => FIGHT_ON_KINDS[e.name] !== undefined).length;
}

/**
 * 22e part two: a melee fight under way now (the reflexes' tick: a melee reaction current, or the program fighting). A mark after
 * FIGHT_ON_GAP_MS without one begins a new fight; a change in the number of foes at hand (a kill, one more) restarts the credit.
 */
export function markFight(bot: Bot, now = Date.now(), foes = bot.entity ? foesAtHand(bot) : 0): void {
  const was = fights.get(bot);
  if (!was || now - was.at > FIGHT_ON_GAP_MS) {
    fights.set(bot, { at: now, foes, since: now });
    return;
  }
  was.at = now;
  if (foes !== was.foes) {
    was.foes = foes;
    was.since = now;
  }
}

/** 22e part two: a melee fight under way, or one within FIGHT_ON_GAP_MS. */
export function fightUnderWay(bot: Bot, now = Date.now()): boolean {
  const mark = fights.get(bot);
  return mark !== undefined && now - mark.at <= FIGHT_ON_GAP_MS;
}

/** 22e part two (pure): the strikes credited after `ms` on the same foes, one a FIGHT_ON_STRIKE_S. */
export function creditAfter(ms: number): number {
  return ms > 0 ? Math.floor(ms / 1000 / FIGHT_ON_STRIKE_S) : 0;
}

/**
 * 22e part two: the strikes credited to the foe being fought now (none without a fight under way). 22e9 (`fresh`,
 * fightOnKnobs.freshCredit): none while `foes`, the foes at hand now (foesAtHand, markFight's count), differ in number from the
 * last mark's: a kill or one more that no mark has seen yet restarts the credit at once.
 */
export function fightCredit(bot: Bot, now = Date.now(), foes = bot.entity ? foesAtHand(bot) : undefined, fresh = fightOnKnobs.freshCredit): number {
  const mark = fights.get(bot);
  if (!mark || now - mark.at > FIGHT_ON_GAP_MS) return 0;
  if (fresh && foes !== undefined && foes !== mark.foes) return 0;
  return creditAfter(now - mark.since);
}

/** For the tests: the mark forgotten. */
export function forgetFight(bot: Bot): void {
  fights.delete(bot);
}

/** 24a2: the kinds the night's rule is for: the zombie's (FIGHT_ON_KINDS' zombie, husk and zombie villager: one health, blow and armour); not the spider. */
export const NIGHT_BARE_KINDS: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager"]);

export interface NightBareState {
  /** At night at the surface of the overworld (caution.ts nightAtSurface, the tick's care). */
  night: boolean;
  /** A shield carried. */
  shield: boolean;
  /** The armour pieces worn but the helmet: a chestplate, leggings, boots. */
  body: number;
  /** The armour points worn (the helmet's). */
  armour: number;
  /** The defend's foe. */
  foe: string;
  weapon: string | null;
  difficulty: string;
  health: number;
  /** reflexes.ts fleeAt now: the low mark the fight must end above. */
  fleeAt: number;
}

export type NightBareRead = { flee: true; cost: number; left: number; why: string } | { flee: false; why: string };

/**
 * 24a2 (pure): whether the defend at `foe` gives way to the group's flight: at night at the surface, no shield, no armour piece
 * but a helmet, a foe of NIGHT_BARE_KINDS, and its cost (fightCost with no shield, at the difficulty, through the helmet) leaving
 * less than fleeAt of the health. Else why not (the defend, the line).
 */
export function nightBareRead(s: NightBareState, knob = fightOnKnobs.nightBare): NightBareRead {
  if (!knob) return { flee: false, why: "the knob is off" };
  if (!s.night) return { flee: false, why: "not night at the surface" };
  if (s.shield) return { flee: false, why: "a shield carried" };
  if (s.body > 0) return { flee: false, why: `${s.body} armour piece${s.body === 1 ? "" : "s"} worn but the helmet` };
  const kind = FIGHT_ON_KINDS[s.foe];
  if (!NIGHT_BARE_KINDS.has(s.foe) || !kind) return { flee: false, why: `a ${s.foe}` };
  const cost = fightCost([s.foe], s.weapon, s.armour, s.difficulty, 0, false);
  const hit = s.weapon ? SWORD_DAMAGE[s.weapon] : undefined;
  if (cost === null || !hit) return { flee: false, why: "no sword" };
  const left = Math.round((s.health - cost) * 10) / 10;
  if (left >= s.fleeAt) return { flee: false, why: `the fight leaves ${left}, at or over the ${s.fleeAt} the flight is at` };
  const strikes = Math.ceil(kind.health / hitOn(hit, kind.armour));
  const blow = Math.round(afterArmour(scaledHit(kind.attack, s.difficulty), s.armour) * 10) / 10;
  return {
    flee: true,
    cost,
    left,
    why: `no shield and no armour but a helmet at night at the surface: the fight would cost ${Math.round(cost * 10) / 10} (${strikes} strikes of the ${s.weapon}, its blows of ${blow} on ${s.difficulty}), leaving ${left > 0 ? left : "nothing"}, under the ${s.fleeAt} the flight is at: away from it, not the fight`
  };
}

/** 24a2: nightBareRead on the bot now, `night` the tick's care (caution.ts), `fleeAt` the reflexes' low mark now. */
export function nightBareNow(bot: Bot, foe: string, night: boolean, fleeAt: number): NightBareRead {
  if (!fightOnKnobs.nightBare || !bot.entity) return { flee: false, why: "the knob is off" };
  const worn = wornNow(bot);
  return nightBareRead({
    night,
    shield: carriesShield(bot),
    body: [worn.chest, worn.legs, worn.feet].filter((p) => p !== null).length,
    armour: armourPoints(worn),
    foe,
    weapon: chooseWeapon(bot),
    // 22e (difficulty.ts): the difficulty as the server told it; unknown: hard.
    difficulty: difficultyOf(bot) ?? "hard",
    health: bot.health,
    fleeAt
  });
}

/** 22e part two: fightOnRead on the bot now. */
export function fightOnNow(bot: Bot, now = Date.now()): FightOnRead {
  if (!fightOnKnobs.on || !bot.entity) return { on: false, why: "the knob is off" };
  if (!fightUnderWay(bot, now)) return { on: false, why: "no fight under way" };
  const entity = bot.entity as unknown as { isInWater?: boolean; effects?: Record<number, unknown> };
  const witherId = bot.registry?.effectsByName?.Wither?.id;
  const withering = witherId !== undefined && !!entity.effects?.[witherId];
  const hostiles = knownHostiles(bot, FIGHT_ON_CLEAR).map((e) => ({ name: e.name, distance: e.distance }));
  return fightOnRead({
    health: bot.health,
    hostiles,
    shooterSees: shooterSeeing(bot) !== null,
    spawnerNear: inSpawnerReach(bot, bot.entity.position),
    weapon: chooseWeapon(bot),
    shield: carriesShield(bot),
    armour: armourPoints(wornNow(bot)),
    // 22e (difficulty.ts): the difficulty as the server told it (mineflayer's own reading is undefined on 1.21.11); unknown: hard.
    difficulty: difficultyOf(bot) ?? "hard",
    fighting: true,
    hurting: onFire(bot.entity) || poisonToCome(bot, now) > 0 || withering || entity.isInWater === true,
    credit: fightCredit(bot, now)
  });
}
