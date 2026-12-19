// 7r, the death of z1u-open-s7 (2026-11-22, 41.0 min, y -41, "slain by Spider", docs/phases/7r.md): a golden helmet, an
// iron chestplate, leggings and boots (15 armour points), a shield and an iron sword. Its digDown fell 6 into a dungeon's
// water at full health; the defend reflex killed two zombies there while two spiders bit it with the shield down (20 to
// 12 in 15 s). At 12 the low-health flight took over (fleeAt: 8, 4 more with two hostiles within 8): "went 5 blocks back
// the way it came", then "0 blocks", and one spider bit it from 11 to 0 in 12 s, once a second, the bot standing. Two
// spiders made no lone fast striker (7l's loneFast.ts: nothing else within 10), and a flight on foot shakes no spider.
//
// The owner's word (2026-11-22): "yes, fight two spiders as well." So a well geared bot (caution.ts wellGeared) fights up
// to two spiders (spider, cave_spider), with at most one slow melee mob beside them (a grown zombie, a husk), at any
// health the fight can still win (pairFightNeed, by the numbers), nothing else dangerous within 10 (no shooter in sight
// within 16, no creeper): 7l's stand, the shield up facing the nearest, the sword after its bite lands on the shield.
// The flight stays for three spiders or more, for a bot not well geared, with a shooter or a creeper about, and when
// the health is under what the fight needs.
//
// Round 22e2 (docs/phases/22e2.md; 22e's open question 8, taken on the owner's standing word): the fight's need was read at
// mineflayer's `bot.game.difficulty`, undefined on 1.21.11 (its protocol sends the difficulty's name where mineflayer reads an
// index: difficulty.ts), so "normal" in every run on easy: a zombie beside the pair at 3 a blow where easy's is 2.5, a cave
// spider's poison counted at 5 where easy has none. `spiderPairKnobs.difficulty` (SPIDERPAIR22E2=off for the line): the
// difficulty as the server tells it (difficulty.ts difficultyOf), "normal" only where none was told.
import type { Bot } from "mineflayer";
import { gearOf, wellGeared, type Gear } from "./caution";
import { chooseWeapon } from "./combat";
import { sleep, type ActionContext } from "./context";
import { difficultyOf } from "./difficulty";
import { fastStriker } from "./loneFast";
import { nearbyEntities, type EntityInfo } from "./observe";
import { poisonToCome } from "./poison";
import { carriesShield, fightMeleeWithShield, readyShield, shieldInOffHand } from "./shield";
import { entityInSight, eyePosition, lineOfSight } from "./sight";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";
import { withParched } from "./parched";
import { NONE_COMING } from "./pickaxeFight";

/** 22e2's switch (the server test's arms): the server's difficulty (difficultyOf); SPIDERPAIR22E2=off reads mineflayer's (the line). */
export const spiderPairKnobs = {
  difficulty: (process.env.SPIDERPAIR22E2 ?? "on").trim().toLowerCase() !== "off"
};

/** 22e2: the difficulty the pair's need is read at: the server's as told (difficultyOf) with the knob on, else mineflayer's; "normal" for none. */
export function pairDifficulty(told: string | null, mineflayers: unknown, knob = spiderPairKnobs.difficulty): string {
  return knob ? (told ?? "normal") : String(mineflayers ?? "normal");
}

export const SPIDERS: ReadonlySet<string> = new Set(["spider", "cave_spider"]);
/** Up to this many spiders fought; one more and the flight (the owner's flee-first). */
export const MAX_SPIDERS = 2;
/** The slow mobs that strike, one of which may stand beside the spiders (not a baby: loneFast.ts fastStriker). */
export const SLOW_MELEE: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager", "drowned"]);
/** The shooters that make any spider fight a flight when one sees the bot within SHOOTER_SIGHT. 17c (parched.ts): the parched too. */
const SHOOTERS = withParched(["skeleton", "stray", "bogged", "pillager", "blaze", "ghast", "witch"]);
/** The spiders and the one beside them, and anything else dangerous, are looked for this near. */
export const PAIR_WITHIN = 10;
const SHOOTER_SIGHT = 16;
/** The nearest spider this near at most (the low-health reflex looks within 8, as 7l's stand). */
const STAND_FROM = 8;
/** What the fight needs beyond its bites: two for the sums' roughness (a missed strike, a leap). */
export const PAIR_MARGIN = 2;
/** 7r: the stand against the two at most this long (each strike's cooldown 0.65 s, three to a spider, their leaps between). */
export const PAIR_STAND_MS = 30_000;
/** One shield fight with the nearest this long at most before the read is taken again. */
const SLICE_MS = 2500;
/** Members not in sight nor in reach this long: none of them comes, the stand is over. */
const NONE_COMING_MS = 3000;

/** Vanilla's maximum health of each. */
const MOB_HEALTH: Record<string, number> = { spider: 16, cave_spider: 12, zombie: 20, husk: 20, zombie_villager: 20, drowned: 20 };
/** Vanilla's attack damage of each (the attribute, before the difficulty). */
const MOB_ATTACK: Record<string, number> = { spider: 2, cave_spider: 2, zombie: 3, husk: 3, zombie_villager: 3, drowned: 3 };
/** A sword's hit (1.21: iron 6, diamond 7, netherite 8); a stand sword only (loneFast.ts STAND_SWORDS). */
const SWORD_HIT: Record<string, number> = { iron_sword: 6, diamond_sword: 7, netherite_sword: 8 };

/** A mob's hit on a player by the difficulty (the game's rule): easy min(d / 2 + 1, d), normal d, hard 1.5 d. */
export function scaledHit(damage: number, difficulty: string): number {
  if (difficulty === "easy") return Math.min(damage / 2 + 1, damage);
  if (difficulty === "hard") return damage * 1.5;
  return damage;
}

/** What armour points leave of a hit (the game's armour rule, no toughness counted): d (1 - min(20, max(a / 5, a - d / 2)) / 25). */
export function afterArmour(damage: number, armour: number): number {
  return damage * (1 - Math.min(20, Math.max(armour / 5, armour - damage / 2)) / 25);
}

/** A cave spider's bite poisons (the game's cave spider): none on easy, 7 s on normal, 15 s on hard, a hurt each 25 ticks. */
export function caveSpiderPoison(difficulty: string): number {
  return difficulty === "hard" ? 12 : difficulty === "normal" ? 5 : 0;
}

/**
 * The health the fight with `foes` needs (pure, for the tests): for each, the strikes the sword needs to kill it (its
 * health left, else its kind's), one bite taken per strike (the shield is down for each strike; the other one bites from
 * the side meanwhile), at the difficulty and through the armour; a cave spider's poison once (it does not stack); and
 * PAIR_MARGIN. z1u-open-s7 on easy (15 points, an iron sword): a spider 3 strikes of 0.88, two 7.3, with a zombie
 * beside them (4 strikes of 1.13) 11.8.
 */
export function pairFightNeed(foes: ReadonlyArray<{ name: string; health?: number }>, weapon: string, armour: number, difficulty: string): number {
  const hit = SWORD_HIT[weapon] ?? 6;
  let need = PAIR_MARGIN;
  let poison = 0;
  for (const f of foes) {
    const hp = f.health !== undefined && f.health > 0 ? f.health : (MOB_HEALTH[f.name] ?? 20);
    need += Math.ceil(hp / hit) * afterArmour(scaledHit(MOB_ATTACK[f.name] ?? 3, difficulty), armour);
    if (f.name === "cave_spider") poison = Math.max(poison, caveSpiderPoison(difficulty));
  }
  return Math.round((need + poison) * 10) / 10;
}

export interface PairRead {
  /** The spiders within PAIR_WITHIN, nearest first (one or two). */
  spiders: EntityInfo[];
  /** The slow mob beside them, if any. */
  beside: EntityInfo | null;
  /** The health the fight needs (pairFightNeed). */
  need: number;
  /** In a few words, for the reaction's reason. */
  why: string;
}

/**
 * Whether the mobs about the bot are a pair of spiders to stand against (pure, for the tests): `hostiles` nearest first,
 * `gear` the bot's (caution.ts gearOf), `health` less the poison's still to come; `isFast` loneFast.ts fastStriker on
 * the client's entity, `canHurt` one in sight or in reach, `shooter` a shooter seeing the bot. Refused (a string, why):
 * not well geared; no spider within 8; three spiders or more within 10; a creeper within 10; a shooter in sight within
 * 16, or one within 10; anything else within 10 but one slow mob that strikes; a lone spider with nothing beside it (7l's
 * at low health, the defend's otherwise); the health under the fight's need. `fighting` (the stand's own look, once it
 * fights): one left alone is fought on, and the need is the bites alone, without PAIR_MARGIN (the margin is for beginning:
 * the first server runs stopped a stand at 12.6 under 12.8 in a closed room, and the flight there was bitten on).
 */
export function readSpiderPair(hostiles: ReadonlyArray<EntityInfo>, s: { gear: Gear; health: number; difficulty: string; fighting?: boolean }, isFast: (e: EntityInfo) => boolean, canHurt: (e: EntityInfo) => boolean, shooter: (e: EntityInfo) => boolean): PairRead | string {
  if (!wellGeared(s.gear) || !s.gear.weapon) return "not well geared";
  const near = hostiles.filter((e) => e.name !== "ender_dragon" && (e.distance <= PAIR_WITHIN || (shooter(e) && e.distance <= SHOOTER_SIGHT)));
  const spiders = near.filter((e) => SPIDERS.has(e.name) && e.distance <= PAIR_WITHIN);
  if (spiders.length > MAX_SPIDERS) return `${spiders.length} spiders within ${PAIR_WITHIN}`;
  const coming = spiders.filter((e) => canHurt(e));
  if (coming.length === 0 || coming[0].distance > STAND_FROM) return "no spider coming within 8";
  const others = near.filter((e) => !SPIDERS.has(e.name));
  const danger = others.find((e) => e.name === "creeper" || SHOOTERS.has(e.name) || shooter(e));
  if (danger) return `${danger.name} ${danger.distance} blocks away`;
  if (others.length > 1) return `${others.length} more hostiles within ${PAIR_WITHIN}`;
  const beside = others[0] ?? null;
  if (beside && (!SLOW_MELEE.has(beside.name) || isFast(beside))) return `${beside.name} ${beside.distance} blocks away`;
  if (spiders.length + (beside ? 1 : 0) < 2 && !s.fighting) return "a lone spider";
  const need = pairFightNeed([...spiders, ...(beside ? [beside] : [])], s.gear.weapon, s.gear.armour, s.difficulty);
  const goOnAt = Math.round((need - (s.fighting ? PAIR_MARGIN : 0)) * 10) / 10;
  if (s.health < goOnAt) return `health ${Math.round(s.health * 10) / 10} under the ${goOnAt} the fight needs`;
  const what = spiders.map((e) => `${e.name} ${e.distance}`).join(" and ");
  return { spiders, beside, need, why: `${what}${beside ? ` and ${beside.name} ${beside.distance} beside them` : ""} blocks away, well geared (${s.gear.weapon}, armour ${s.gear.armour} and a shield): fought with the shield, no flight shakes a spider (the fight needs ${need})` };
}

/**
 * Whether the eyes see some of a spider's box: its axis (entityInSight), else a corner of the box a little inside it.
 * A spider is 1.4 wide and climbs: one against a wall has its axis in the wall's cell (the server test: two spiders by
 * the room's wall 4.1 off, "not in sight" by the axis, the low-health flight from them), while a side of it is in the
 * open and it bites from there.
 */
export function spiderInSight(bot: Bot, entity: { position?: { x: number; y: number; z: number } | null; width?: number; height?: number }): boolean {
  if (!entity.position) return false;
  if (entityInSight(bot, entity as never)) return true;
  const eye = eyePosition(bot);
  const w = Math.max(0, (entity.width ?? 1.4) / 2 - 0.1);
  const h = entity.height ?? 0.9;
  const p = entity.position;
  for (const dx of [-w, w]) for (const dz of [-w, w]) for (const dy of [0.1, Math.max(0.1, h - 0.1)]) if (lineOfSight(bot, eye, { x: p.x + dx, y: p.y + dy, z: p.z + dz })) return true;
  return false;
}

/** Shooters seeing the bot, for the reads below: in sight within SHOOTER_SIGHT. */
function seesBot(bot: Bot, e: EntityInfo): boolean {
  const entity = bot.entities[e.id];
  return SHOOTERS.has(e.name) && !!entity && e.distance <= SHOOTER_SIGHT && entityInSight(bot, entity);
}

/** The pair about the bot now (for the reflexes), or why not: the tick's hostiles, its `canHurt` and `shooter`. */
export function spiderPairAbout(bot: Bot, hostiles: ReadonlyArray<EntityInfo>, canHurt: (e: EntityInfo) => boolean, shooter: (e: EntityInfo) => boolean = (e) => seesBot(bot, e), fighting = false): PairRead | string {
  // A spider seen by a side of its box can hurt the bot too (spiderInSight).
  const can = (e: EntityInfo): boolean => canHurt(e) || (SPIDERS.has(e.name) && !!bot.entities[e.id] && spiderInSight(bot, bot.entities[e.id]));
  return readSpiderPair(hostiles, { gear: gearOf(bot), health: bot.health - poisonToCome(bot), difficulty: pairDifficulty(difficultyOf(bot), bot.game?.difficulty), fighting }, (e) => fastStriker((bot.entities[e.id] ?? e) as never), can, shooter);
}

/** The pair read afresh from the client (the stand's own look between its strikes): `fighting` (readSpiderPair). */
function pairNow(bot: Bot): PairRead | string {
  const canHurt = (e: EntityInfo): boolean => {
    const entity = bot.entities[e.id];
    return !!entity && (entityInReach(bot, entity).ok || entityInSight(bot, entity));
  };
  return spiderPairAbout(bot, nearbyEntities(bot, { kind: "hostile", maxDistance: SHOOTER_SIGHT }), canHurt, (e) => seesBot(bot, e), true);
}

/**
 * Stands against the pair (7r): the best sword in hand, the shield up facing the nearest until one is in reach (they
 * come; the bot does not chase), then 7l's shield rule with the nearest in reach (shield.ts fightMeleeWithShield: up
 * while it winds up, down for one strike after its bite), in slices, the read taken again between them. Ends when all
 * are dead or gone, when none comes, when the read refuses (a third spider, a shooter, a creeper, the health under the
 * need: the flight's then), or after `ms`.
 * 20e3 (pickaxeFight.ts, docs/phases/20e3.md): `use`, another weapon and read for the same stand: the best pickaxe with no
 * sword to be made, and its read of the cave spiders (or the melee mobs in a mineshaft corridor) about the bot; none coming
 * (its NONE_COMING) ends it as "no spider coming" does.
 */
export async function standAgainstPair(ctx: ActionContext, ms: number = PAIR_STAND_MS, use?: { weapon: string | null; read: () => PairRead | string }): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  const weapon = use ? use.weapon : chooseWeapon(bot);
  const item = weapon ? bot.inventory.items().find((i) => i.name === weapon) : undefined;
  if (item && bot.heldItem?.name !== weapon) await bot.equip(item, "hand").catch(() => undefined);
  if (carriesShield(bot) && !shieldInOffHand(bot)) await readyShield(bot).catch(() => false);
  const killed: string[] = [];
  const fought = new Set<number>();
  let raised = false;
  let comingAt = Date.now();
  const lower = (): void => {
    if (raised) bot.deactivateItem();
    raised = false;
  };
  const health = (): string => `health ${Math.round(health0)} to ${Math.round(bot.health)}`;
  const done = (what: string): string => `${killed.length ? `killed ${killed.join(" and ")}` : "killed none"}; ${what}; ${health()}`;
  try {
    while (Date.now() - t0 < ms) {
      const read = use ? use.read() : pairNow(bot);
      if (typeof read === "string") {
        const left = [...fought].filter((id) => bot.entities[id] && !deathOf(bot, id) && !isDead(bot, bot.entities[id]) && bot.entities[id].position.distanceTo(bot.entity.position) <= PAIR_WITHIN);
        if (left.length === 0 && (read.startsWith("no spider coming") || read === NONE_COMING || read.startsWith("none within"))) return done(killed.length ? "none left of them" : "none of them about");
        return done(`stopped: ${read}${/^health/.test(read) ? ", the flight's" : ""}`);
      }
      const members = [...read.spiders, ...(read.beside ? [read.beside] : [])];
      for (const m of members) fought.add(m.id);
      const inReach = members.find((m) => {
        const e = bot.entities[m.id];
        return !!e && entityInReach(bot, e).ok;
      });
      if (inReach) {
        lower();
        comingAt = Date.now();
        const r = await fightMeleeWithShield(ctx, inReach.id, weapon, Math.min(SLICE_MS, Math.max(500, ms - (Date.now() - t0))));
        if (r.killed) killed.push(inReach.name);
        continue;
      }
      const seen = members.filter((m) => {
        const e = bot.entities[m.id];
        return !!e && (SPIDERS.has(m.name) ? spiderInSight(bot, e) : entityInSight(bot, e));
      });
      if (seen.length > 0) comingAt = Date.now();
      else if (Date.now() - comingAt > NONE_COMING_MS) return done("none of them comes (out of sight)");
      // Not in reach yet: facing the nearest, the shield up (a leap and a bite land on it), no step toward it.
      const face = bot.entities[(seen[0] ?? members[0]).id];
      if (face) await bot.lookAt(face.position.offset(0, (face.height ?? 0.9) * 0.6, 0), true).catch(() => undefined);
      if (shieldInOffHand(bot) && !raised) {
        bot.activateItem(true);
        raised = true;
      }
      await sleep(ctx, 50);
    }
    return done(`still at it after ${Math.round(ms / 1000)} s`);
  } finally {
    lower();
  }
}
