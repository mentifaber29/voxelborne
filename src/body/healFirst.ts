// Round 21b (docs/phases/21b.md), the owner's word of 2026-12-06 after the causes of the z21 deaths: "low health has to be
// healed in any case, he can't keep running around from reflex to reflex ... above all he should not go into melee with low
// health; in such a case he should also always first wall himself in when nothing else works, and heal himself, no matter what
// rules there are for the mobs in question ... so healing always comes before fighting. ... no shield [should] also count
// in the decision against the Nether mobs ... so rather flee or build up instead of melee."
//
// The three deaths:
// - z21c (153.2 min, a fortress, "withered away"): in the fortress never above 19 after 151.5 min. A break-off's walls healed it
//   12 to 16, then the model's findSpawner walked on at 12 to 16 with no mob near and blazes far off, into a group (2 wither
//   skeletons, 2 blazes): the group's flight at 16 took 9 in 6 hits, and at its end at 8.8 the low-health branch's fight at hand
//   (atHandFought, a wither skeleton 2.3 off: "fought rather than hidden from") took it to 4.3; the model's pillar was cut by a
//   fourth one at 1.1 (the same fight), and the Wither did the rest.
// - z21b (233.1 min, a warped forest, endermen): at 8 the flee mark cut the defend, and the low-health branch fought on at hand
//   (fight_close, an enderman 1.3 off: 8 to 1.4); a second came, and climb_away at 1.4 fought on, "it is on the bot" (within 4).
// - z21g (314.6 min, a fortress bridge): the last shield broke on a wither skeleton's first blow; two of them weigh 2, under the
//   bar of 3 at 19 health, so the defend fought them with no shield (19.5 to 15.1), and the group's flight at 16 died.
//
// What this round adds, each behind its knob (healFirstKnobs, the server test's arms: heal21b.itest.ts):
// - `hold` (K1): health under `below` and no known hostile within HEAL_CLEAR, none shooting and no shooter seeing the bot, no mob's
//   hit within the meal's MEAL_AFTER_HIT_MS: the body holds still and heals up to `upTo` before it gives the bot back to a program
//   or a reflex's walk (the reaction heal_up: the meal by the gap rule while the bar is under 20, else the stand on the bar's
//   saturation). Ended by a hostile within HEAL_BREAK, a hit, a shooter's sight, fire, no rise in HEAL_STALL_MS, or HEAL_HOLD_MS;
//   after an end that did not heal, not again for HEAL_QUIET_MS. Not in the blaze cage (21a's rules), not in the End with the
//   dragon alive, not in water, not off the ground, not with nothing to heal on (the bar under 18 and no food), not while the
//   program's calls in flight all hold the bot where it stands (RESTING_CALLS: a wait, a meal, a craft, a smelt, a chest's
//   work: it heals there as in the hold; the owner's "not keep running around with low health" is the walk, cut at its first call).
// - `walls` (K1): the same with a shooter seeing the bot (and no striker within HEAL_CLEAR): the roofed walls where they close with
//   no cell held (bunker, walls first), then the low hold in them (respawnNight.ts holdLow, to HEALED_AT); no walls: nothing.
// - `noMelee` (K2): in the low-health branch (fleeAt: 8, 12 under the Wither), where the line fought at hand (atHandFought, the
//   lone fast striker's and the lone wither skeleton's stands, the spider pair, the kin, climb_away's "fought on"): up a pillar
//   where the foe is not on the bot yet (beyond CLIMB_ONLY_BEYOND: the line's own measure of a climb with one at 2 off, 6 of 8
//   dead) and the pillar plan holds (pillarUp.ts: pillar-proof mobs only, no shooter in sight); else the roofed walls where they
//   close with no cell held and the foe not at hand (WALLS_BEYOND 2.5, the line's WITHER_AT_HAND: within it the walls' clicks take
//   its blows, two neighbours died so), then the low hold in them; the fight only where neither can be had (no blocks, no room, a cell held),
//   and from an enderman (NO_WALLS_FROM: it is at the bot before they close, the server test's walls 2 of 3 dead, its line's
//   shielded fight 3 of 3 alive; 12l's "none once they are near"). Neither pillar (K2, K3) is begun
//   under a ceiling it must dig first (the server test's z21g: 1 of 4 climbed in 7 s under 6 blows).
// - `noShieldBar` (K3): no shield in hand or carried, in the Nether, a Nether striker in the group (NO_SHIELD_STRIKERS: not an
//   enderman, not a small magma cube): the group's bar one blow lower (noShieldNeed), so two wither skeletons are a flight at
//   full health.
// - `noShieldPillar` (K3): no shield carried, in the Nether, every striker within PROOF_NEAR a pillar-proof Nether one and the
//   pillar plan holding: up a pillar (4 high from wither skeletons, pillarKnobs.witherHigh) rather than the defend's melee or the
//   group's flight, at any health, from strikers not on the bot yet (beyond CLIMB_ONLY_BEYOND, as K2) and not from a wither
//   skeleton coming within 6 (14k2's rule, witherClimb.ts witherClimbRead; K2's pillar the same); one on the bot: the group's
//   flight on the lowered bar, or the defend.
//
// Round 22e4 (docs/phases/22e4.md; 22e2's open questions 8 and 11, taken on the owner's standing word), each behind its knob:
// - `spiderEnd` (K2; LOWSPIDER22E4=off for the line): spiders climb, and K2's walls where the bot stands, begun with them at 3.3,
//   are walls with a spider in the work. 7r's drill `cavepair` (z1u-open-s7's dungeon, two cave spiders at 3.3, health 8, the
//   need read for easy since 22e2: the pair's stand, then K2): walled on the spot, 4 and 5 bites, lowest 4.5 and 3.6, one rep 3 of
//   4 sides (10 refused); the line's flight (the need read for normal) ran 11 blocks to 20a's dead end and walled in there 14 from
//   them, 0 bites, 3 of 3. So from a spider (spider, cave_spider), where K2's way is the walls and the low-health flight reads 20a's
//   dead end now (reflexes.ts deadEndAtHand: the flight's own first read, its far end on a way away from them, 22e2's), with its
//   far end farther from them than the foe stands: the flight there and the walls at its end (spiderEndFirst); the walls where the
//   bot stands only where none is.
// - `witch` (K1; HEALWITCH22E4=off for the line): a witch throws at what it sees within 16, and its potions go through armour and
//   the shield; nothing of the hold's ends gave way to one (no hostile within 8, no hit yet, it is no shooter of climbRule.ts). 8i's
//   drill `hurt` (health 10, a witch 12 north): the hold stood 10.7 and 13.7 s at the surface with the witch 9.7 off throwing, to
//   0.1 and 0, where 9e measured 8i's shaft at once and 10 kept. So a known witch in sight within WITCH_SIGHT (reflexes.ts
//   witchThrowingKnown, the witch branch's own read) keeps the hold from beginning and ends one under way, again at once: 8i's
//   answer next (its shaft at night at the surface, else the flight or its fight).
//
// Round 22e6 (docs/phases/22e6.md; 22e4's open questions 1 and 2, taken on the owner's standing word), each behind its knob:
// - `poison` (K1; HOLDPOISON22E6=off for the line): in 8i's shaft, out of the witch's sight and under its poison, the hold began
//   on the health less the poison to come, stood 12 to 16 s, ate at most one cooked_chicken (the gap rule) and held off 8i's and
//   9e's meal of the most saturation (cooked_porkchop at any bar under 20, which outheals Poison I): 8i's drill (witch8i.itest.ts
//   zombie, poisoned, run) lowest 0.9 to 8.6 with the hold, 8.2 to 14.5 with it off (22e4's hold-off arm, 9e's numbers). So no
//   hold in the open while a witch's poison is on (witch.ts witchPoisoned, 9e's read: poisoned with a witch about within 60 s), one
//   under way ended, again once the poison is gone: 8i's and 9e's meals heal there. Other poisons (a cave spider's, a bogged's) keep
//   the hold; K1's walls in a shooter's sight are not this case and stay as they were.
// - `full` (K1; HOLDFULL22E6=off for the line): the start reads the health less the poison to come, the step the health itself,
//   so a poisoned bot at 19 or 20 began and ended a hold at once, again and again (22e4's witch-fix poisoned rep 1: 16 heal_up
//   lines in 8 s, "held 0 s; health 20 to 20, the bar 20/20: healed to 20"). So no hold where the health itself is at `upTo`.
import { sleep, type ActionContext } from "./context";
import { chooseFood, eat } from "./food";
import { stopNavigation } from "./nav";
import { SPIDERS } from "./spiderPair";

/** K1: the hold begins under this (the meal step's hurt mark EAT_WHEN_HURT_BELOW_HEALTH, recover()'s RECOVER_TO_HEALTH, the model's LOW HEALTH hint's "until health is above 14"). */
export const HEAL_BELOW = 14;
/** K1: and heals up to this: near full (the bunker's and the low hold's 16 is the walls' mark; in the open with no mob near two more cost about 1 to 8 s). */
export const HEAL_UP_TO = 18;
/** K1: no known hostile this near for the hold to begin (between the low-health branch's ATTACKER_RANGE 8 and the flight's FLEE_DISTANCE 16). */
export const HEAL_CLEAR = 12;
/** K1: a known hostile this near ends the hold (ATTACKER_RANGE: the low-health branch's own range takes over). */
export const HEAL_BREAK = 8;
/** K1: the hold at most this long. */
export const HEAL_HOLD_MS = 60_000;
/** K1: no rise of the health in this long ends the hold (the Wither or the poison faster than the healing). */
export const HEAL_STALL_MS = 12_000;
/** K1: after a hold that ended without healing, none again for this long (the program has the bot). */
export const HEAL_QUIET_MS = 30_000;
/** K1: natural healing needs the bar at this or more (HEALS_FROM_FOOD). */
const HEALS_FROM = 18;

export const healFirstKnobs = {
  /** K1: the hold to heal up in the open when no mob is near. */
  hold: true,
  /** K1: in a shooter's sight with no striker near, the roofed walls and the hold in them. */
  walls: true,
  /** K1: the marks. */
  below: HEAL_BELOW,
  upTo: HEAL_UP_TO,
  /** K2: at low health no melee where a pillar or the roofed walls can be had. */
  noMelee: true,
  /** K3: no shield, a Nether striker in the group: the group's bar one blow lower. */
  noShieldBar: true,
  /** K3: no shield, pillar-proof Nether strikers about: up a pillar rather than the melee or the group's flight. */
  noShieldPillar: true,
  /** 22e4 (K2): from spiders, the flight to 20a's dead end away from them before the walls where the bot stands (LOWSPIDER22E4=off: the line). */
  spiderEnd: (process.env.LOWSPIDER22E4 ?? "on").trim().toLowerCase() !== "off",
  /** 22e4 (K1): no hold with a known witch in sight within 16, one under way ended (HEALWITCH22E4=off: the line). */
  witch: (process.env.HEALWITCH22E4 ?? "on").trim().toLowerCase() !== "off",
  /** 22e6 (K1): no hold while a witch's poison is on (witch.ts witchPoisoned), one under way ended (HOLDPOISON22E6=off: the line). */
  poison: (process.env.HOLDPOISON22E6 ?? "on").trim().toLowerCase() !== "off",
  /** 22e6 (K1): no hold where the health itself (the poison to come not counted) is at `upTo` already (HOLDFULL22E6=off: the line). */
  full: (process.env.HOLDFULL22E6 ?? "on").trim().toLowerCase() !== "off"
};

/** K3: the Nether strikers a shield is the line's answer to (the brief's "wither skeletons, blazes, piglin brutes, hoglins and the like"). */
export const NO_SHIELD_STRIKERS: ReadonlySet<string> = new Set(["wither_skeleton", "blaze", "piglin", "piglin_brute", "hoglin", "zoglin", "zombified_piglin"]);
/** K3: of those, the ones a pillar keeps off (pillarUp.ts PILLAR_PROOF's Nether kinds). */
export const NO_SHIELD_PILLAR_PROOF: ReadonlySet<string> = new Set(["wither_skeleton", "piglin_brute", "hoglin", "zoglin", "zombified_piglin"]);
/** K1: the program's calls that hold the bot where it stands (the hold would only cut them; the next walk is cut at its start). */
const RESTING_CALLS: ReadonlySet<string> = new Set(["wait", "eat", "sleep", "craft", "smelt", "equip", "wearArmor", "chestContents", "deposit", "withdraw", "chat", "whisper"]);

export interface HealStartState {
  /** The health less what the poison will still take. */
  health: number;
  food: number;
  /** Safe food carried (food.ts chooseFood). */
  canEat: boolean;
  /** The nearest known hostile's distance (mobKnown.ts), null for none within the read. */
  nearest: number | null;
  /** A shooter within its range sees the bot (climbRule.ts shooterSeeing), or a shot is on its way. */
  shooterSees: boolean;
  /** A mob's hit within the meal's MEAL_AFTER_HIT_MS. */
  hitLately: boolean;
  burning: boolean;
  /** On the ground, out of water and lava, on no vehicle. */
  steady: boolean;
  /** The blaze cage's phase (21a's rules there), or the End with the dragon alive, or a portal fight: none of the hold's. */
  elsewhere: string | null;
  /** The program's calls in flight (calls.ts callsInFlight); empty between programs. */
  calls: readonly string[];
  /** The roofed walls can close here with no cell held, blocks carried for them. */
  wallsClose: boolean;
  now: number;
  /** No hold before this (HEAL_QUIET_MS after one that did not heal). */
  quietUntil: number;
  /** 22e4: a known witch in sight within WITCH_SIGHT, its distance (reflexes.ts witchThrowingKnown); null or absent for none. */
  witch?: number | null;
  /** 22e6: the health itself, the poison to come not counted (bot.health); absent: not read. */
  plain?: number;
  /** 22e6: a witch's poison on (witch.ts witchPoisoned: poisoned with a witch about within 60 s); absent: none. */
  witchPoison?: boolean;
}

export type HealStart = { how: "open" | "walls"; why: string };

const r1 = (v: number): number => Math.round(v * 10) / 10;

/**
 * K1 (pure): whether the hold begins now, and how: in the open, or in the roofed walls (a shooter sees the bot).
 * 22e4 (`witch`): not with a known witch in sight within WITCH_SIGHT (8i's answer has it).
 * 22e6 (`full`): not where the health itself is at `upTo` already (the step would end it at once, healed); (`poison`): no hold in
 * the open while a witch's poison is on (8i's and 9e's meal of the most saturation heals there; the walls from a shooter as before).
 */
export function healStart(s: HealStartState, knobs: { hold: boolean; walls: boolean; below: number; upTo: number; witch?: boolean; poison?: boolean; full?: boolean } = healFirstKnobs): HealStart | null {
  if (!knobs.hold || s.health >= knobs.below || s.now < s.quietUntil) return null;
  if (knobs.full && s.plain !== undefined && s.plain >= knobs.upTo) return null;
  if (s.elsewhere || s.burning || !s.steady || s.hitLately) return null;
  if (s.nearest !== null && s.nearest <= HEAL_CLEAR) return null;
  if (knobs.witch && s.witch != null) return null;
  if (s.food < HEALS_FROM && !s.canEat) return null;
  if (restingOnly(s.calls)) return null;
  const head = `health ${r1(s.health)}/20, no mob within ${HEAL_CLEAR}`;
  if (s.shooterSees) {
    if (!knobs.walls || !s.wallsClose) return null;
    return { how: "walls", why: `${head} but a shooter sees the bot: walled in with a roof to heal before walking on` };
  }
  if (knobs.poison && s.witchPoison) return null;
  return { how: "open", why: `${head}: held to heal up to ${knobs.upTo} before walking on` };
}

export interface HealHoldState {
  health: number;
  upTo: number;
  /** The nearest known hostile's distance, null for none. */
  nearest: number | null;
  shooterSees: boolean;
  /** A mob's hit since the hold began. */
  hit: string | null;
  burning: boolean;
  /** Since the health last rose (or the hold began). */
  stalledMs: number;
  elapsedMs: number;
  /** 22e4: a known witch in sight within WITCH_SIGHT, its distance; null or absent for none. */
  witch?: number | null;
  /** 22e6: a witch's poison on (witch.ts witchPoisoned); absent: none. */
  witchPoison?: boolean;
}

/** `again`: the hold may begin again at once (healed, or a hostile came near: the reflexes have it); else HEAL_QUIET_MS first. */
export type HealHoldStep = { do: "hold" } | { do: "end"; again: boolean; why: string };

/**
 * K1 (pure): the open hold's next step. 22e4 (`witch`): a known witch in sight within WITCH_SIGHT ends it, again at once (8i's answer
 * next). 22e6 (`poison`): a witch's poison on ends it, again at once (healStart holds off while it is on; 8i's meal next).
 */
export function healHoldStep(s: HealHoldState, witchKnob = healFirstKnobs.witch, poisonKnob = healFirstKnobs.poison): HealHoldStep {
  if (s.health >= s.upTo) return { do: "end", again: true, why: `healed to ${r1(s.health)}` };
  if (s.nearest !== null && s.nearest <= HEAL_BREAK) return { do: "end", again: true, why: `a hostile came within ${r1(s.nearest)}` };
  if (witchKnob && s.witch != null) return { do: "end", again: true, why: `a witch in sight ${r1(s.witch)} blocks away (its potions go through armour and the shield)` };
  if (poisonKnob && s.witchPoison) return { do: "end", again: true, why: "a witch's poison on (a meal of the most saturation outheals it, not the hold)" };
  if (s.hit) return { do: "end", again: false, why: `struck by ${s.hit}` };
  if (s.shooterSees) return { do: "end", again: false, why: "a shooter sees the bot" };
  if (s.burning) return { do: "end", again: false, why: "on fire" };
  if (s.stalledMs >= HEAL_STALL_MS) return { do: "end", again: false, why: `the health not risen in ${Math.round(s.stalledMs / 1000)} s` };
  if (s.elapsedMs >= HEAL_HOLD_MS) return { do: "end", again: false, why: `the hold's limit (${HEAL_HOLD_MS / 1000} s)` };
  return { do: "hold" };
}

/** What the open hold reads of the world at each step (the reflexes' own readings). */
export interface HealRead {
  nearest: number | null;
  shooterSees: boolean;
  /** The name of a mob that hit the bot since `since`, or null. */
  hitSince: (since: number) => string | null;
  /** 22e4: a known witch in sight within WITCH_SIGHT, its distance; null or absent for none. */
  witch?: number | null;
  /** 22e6: a witch's poison on (witch.ts witchPoisoned); absent: none. */
  witchPoison?: boolean;
}

/**
 * K1: the hold in the open: the bot stopped where it stands, the meal by the gap rule (food.ts chooseFood) while the bar is under
 * 20, else the stand on the bar's saturation, until healHoldStep ends it. Says what it did, for the model.
 */
export async function healHold(ctx: ActionContext, read: () => HealRead, burning: () => boolean, upTo = healFirstKnobs.upTo): Promise<{ again: boolean; text: string }> {
  const { bot } = ctx;
  stopNavigation(bot);
  for (const control of ["forward", "back", "left", "right", "sprint", "jump", "sneak"] as const) bot.setControlState(control, false);
  const t0 = Date.now();
  const from = bot.health;
  let best = bot.health;
  let risenAt = t0;
  const meals: string[] = [];
  let failedMealAt = 0;
  for (;;) {
    const now = Date.now();
    if (bot.health > best + 0.01) {
      best = bot.health;
      risenAt = now;
    }
    const seen = read();
    const step = healHoldStep({ health: bot.health, upTo, nearest: seen.nearest, shooterSees: seen.shooterSees, hit: seen.hitSince(t0), burning: burning(), stalledMs: now - risenAt, elapsedMs: now - t0, witch: seen.witch ?? null, witchPoison: seen.witchPoison ?? false });
    if (step.do === "end") {
      const ate = meals.length ? `, ate ${meals.join(", ")}` : "";
      return { again: step.again, text: `held ${Math.round((now - t0) / 1000)} s${ate}; health ${r1(from)} to ${r1(bot.health)}, the bar ${bot.food}/20: ${step.why}` };
    }
    const food = bot.food < 20 && now - failedMealAt > 2000 ? chooseFood(bot) : null;
    if (food) {
      try {
        const r = await eat(ctx, food);
        meals.push(r.ate);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failedMealAt = Date.now();
      }
      continue;
    }
    await sleep(ctx, 250);
  }
}

export interface LowNoMeleeState {
  /** In the low-health branch (fleeAt) or under it. */
  low: boolean;
  sealed: boolean;
  /** The foe's distance. */
  foeAt: number;
  /** The pillar plan holds (pillarUp.ts pillarPlanOf). */
  pillarOk: boolean;
  /** Blocks carried for the walls (wallBlocks.ts carriedWallBlocks) and the walls' need (BUNKER_BLOCKS). */
  blocks: number;
  need: number;
  wallsClose: boolean;
  held: number;
  /** The foe's kind (NO_WALLS_FROM). */
  foe: string;
}

/**
 * K2: no walls from these at hand; the line's fight stays. An angry enderman is at the bot before the walls close (12l: its walk at
 * ENDERMAN_RUN_BPS, "none once they are near", the nook only with the time to dig it) and walks into the bot's cell while they are
 * set: the server test's z21b part on the sky arena (health 8, one 2.9 off) died 2 of 3 in the walls, each in 4 s (4 blows, the shield
 * down for each click), the line's shielded fight lived 3 of 3 and killed it (docs/phases/21b.md). The pillar is not from one
 * either (pillarUp.ts: it teleports; climb_away's).
 */
export const NO_WALLS_FROM: ReadonlySet<string> = new Set(["enderman"]);

/**
 * K2: the walls only from a foe beyond this, the line's own at-hand mark (reflexes.ts WITHER_AT_HAND, 5j: at low health, armed,
 * one this close is fought). One within it follows the bot into the walls' ring while they are set, and their clicks, the shield
 * down for each, take its blows (14k's open point 4: the walls begun with them at the bot). The neighbours on the fix
 * (docs/phases/21b.md section 5): the walls begun within it died 6 of 6 (15f2's struck at 2.1 and 2.2, 12r's pig2 at 1.7, pig2low
 * at 1.5, 2.4 and 2.4), where their records' shielded fights lived 16 of 16, 3 of 3 and 14 of 14; on this mark those cases lived
 * 4 of 4, 2 of 2 and 3 of 3. Beyond it z21c's skeleton 2.6 off was walled 6 of 6 (newly summoned, it still stood); 15f2's struck
 * at 3.6, after the bot, died once (the record's question 4).
 */
export const WALLS_BEYOND = 2.5;

/** The line's own distance within which a climb is not begun (reflexes.ts CLIMB_ONLY_BEYOND: one on the bot hits it all the way up). */
export const ON_THE_BOT = 4;

/**
 * K2, K3 (pure): a pillar is begun only from a foe not on the bot yet (beyond ON_THE_BOT) and with no ceiling to dig first (the
 * server test's z21g, a climb begun with one 2.2 off under a ceiling: 1 of 4 climbed in 7 s under 6 blows).
 */
export function pillarBegins(foeAt: number, plan: { ok: boolean; dig: readonly unknown[] } | null): boolean {
  return foeAt > ON_THE_BOT && !!plan && plan.ok && plan.dig.length === 0;
}

/**
 * K2 (pure): at low health, the way instead of the melee: "pillar" where the foe is not on the bot yet and the pillar plan holds,
 * else "walls" where the roofed walls close with no cell held, the foe not at the bot yet (WALLS_BEYOND) and not one of
 * NO_WALLS_FROM; null: none can be had (the fight as before).
 */
export function lowNoMeleeWay(s: LowNoMeleeState, knob = healFirstKnobs.noMelee): "pillar" | "walls" | null {
  if (!knob || !s.low || s.sealed) return null;
  if (s.pillarOk && s.foeAt > ON_THE_BOT) return "pillar";
  if (s.blocks >= s.need && s.wallsClose && s.held === 0 && s.foeAt > WALLS_BEYOND && !NO_WALLS_FROM.has(s.foe)) return "walls";
  return null;
}

/**
 * 22e4 (pure): from spiders, the flight to 20a's dead end before K2's walls where the bot stands: the knob on, K2's way the walls
 * (lowNoMeleeWay), the foe a spider (spiderPair.ts SPIDERS), a dead end read now (reflexes.ts deadEndAtHand) whose far end is
 * farther from them (`clear`, deadEnd.ts DeadEnd's) than the foe stands from the bot (`foeAt`). The walls where the bot stands
 * else, as before; K2's pillar (a foe beyond ON_THE_BOT) or no way at all as before.
 */
export function spiderEndFirst(s: { way: "pillar" | "walls" | null; foe: string; foeAt: number; clear: number | null }, knob = healFirstKnobs.spiderEnd): boolean {
  return knob && s.way === "walls" && SPIDERS.has(s.foe) && s.clear !== null && s.clear > s.foeAt;
}

/** K3 (pure): no shield carried, in the Nether, a Nether striker among `names`. */
export function noShieldNether(names: readonly string[], shield: boolean, dimension: string, knob = healFirstKnobs.noShieldBar): boolean {
  return knob && !shield && dimension === "the_nether" && names.some((n) => NO_SHIELD_STRIKERS.has(n));
}

/** K3 (pure): the group's bar one blow lower without a shield (3 to 2, 2 to 1.5, 1.5 stays). */
export function noShieldNeed(need: number, noShield: boolean): number {
  return noShield ? Math.max(1.5, need - 1) : need;
}

/**
 * K3 (pure): the pillar rather than the melee or the group's flight: no shield carried, in the Nether, the strikers within reach
 * (`near`: within the pillar's PROOF_NEAR) all pillar-proof Nether ones and at least one of them, the pillar plan holding.
 */
export function noShieldPillarWanted(near: readonly string[], shield: boolean, dimension: string, pillarOk: boolean, knob = healFirstKnobs.noShieldPillar): boolean {
  return knob && !shield && dimension === "the_nether" && pillarOk && near.length > 0 && near.every((n) => NO_SHIELD_PILLAR_PROOF.has(n));
}

/**
 * K1 (pure): the hurt the hold gives way to as a quiet chore (gearDanger.ts choreCut, CHORE_HURT_MS): a mob's hit only, the ms since
 * the last hurt else none. The Wither's and the poison's ticks alone are no reason: the hold's meal outheals the Wither (at a bar of
 * 20 with saturation a point each half second, the Wither I a point each 2 s), and its own HEAL_STALL_MS ends it where they do not.
 * The server test's z21c16 fix arm (a wither skeleton's blow, then no mob within 12): begun and cut 12 times in 7 s, the program
 * cut 3 times between, 10.4 to 7.4; then held 16 s and healed to 18.6 (docs/phases/21b.md).
 */
export function healHurtMs(msSinceHurt: number, mobHitLately: boolean): number {
  return mobHitLately ? msSinceHurt : Number.POSITIVE_INFINITY;
}

/** K1: the hold's reading of the program's calls (exported for the unit test). */
export function restingOnly(calls: readonly string[]): boolean {
  return calls.length > 0 && calls.every((c) => RESTING_CALLS.has(c));
}
