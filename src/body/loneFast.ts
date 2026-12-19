// 7l, the death of z1s-s1 (2026-11-22, 40.4 min, y -44): a diamond sword (7a's better sword, made at 34.4) and a
// shield, no armour, health 8 at food 16 to 17. From 39.95 the low-health reflex ran from one spider at health 8
// (reflexes.ts fleeAt: 8 or less with a hostile within 8 is a flight): "went 21 blocks back the way it came; still 1
// hostile within 14 blocks, nearest spider 4.3", again, then a creeper's meeting; the spider bit the bot four times
// meanwhile (8, 6, 4, 2, 0) and killed it at 40.35. A spider is about as fast as a walking player, climbs the walls a
// flight goes along and leaps at its prey: a flight on foot does not shake it, and it bites the back that runs. What a
// player does with a good sword: turns and fights the lone spider behind the shield (a diamond sword kills one in 3
// hits).
//
// So at low health one fast mob that strikes, alone, with an iron sword or better carried, is stood against: the
// shield up facing it until it comes into reach (no chase), then the shield rule of the mobs that strike (shield.ts
// fightMeleeWithShield: up while it winds up, down for one hit after its swing). The flight stays for a group (the
// owner's flee-first), for a bot without a sword or with a stone or wooden one, and for the slow mobs (a zombie is
// shaken off by a flight).
//
// wolf1 (local-tobycm10 run 02, the line 8c79cd7b, 8.1 min, "slain by Wolf"; docs/phases/wolf1.md). The owner's word
// (2026-12-16, translated): "a wolf angry at the bot should simply be killed too where it can be, also without armour, as
// long as it has a sword." At health 8 with a stone sword, no armour and no shield, the flight from the one wolf left of a
// pack: it caught up after every leg (39, 29 and 46 blocks run), bit the bot down from 8 over three minutes and killed it.
// So a lone wolf (hostile to the body: its bite, or the bot's blow on it or its pack, kept while the game says it is angry:
// wolfAnger.ts) is stood against with any sword, wooden to netherite, armour or not, shield or not. loneFastKnobs.wolfAnySword
// (off: the line's iron or better for a wolf too). At low health wolf1b answers wolves alone before this (wolfPack.ts, the
// owner's word: one fought at any health, more of them from a pillar 2 over their floor, never walls): the stand here is
// for a wolf with other mobs about, behind 21b's walls or pillar; alone, 21b's walls held the bot in them with the wolf
// outside for 150 s in 5 of 6 trials at health 6 (wolf1.itest.ts matrix, `stand`). Measured: wolf1.test.ts, wolf1.itest.ts.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { sleep, type ActionContext } from "./context";
import { chooseWeapon } from "./combat";
import type { EntityInfo } from "./observe";
import { carriesShield, fightMeleeWithShield, readyShield, shieldInOffHand } from "./shield";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";

/** Mobs that strike and that a flight on foot does not shake: they climb (spiders), leap, or run as fast as a player. */
export const FAST_STRIKERS: ReadonlySet<string> = new Set(["spider", "cave_spider", "wolf", "silverfish", "endermite"]);
/** The zombie kinds whose babies run half as fast again as the grown ones (as fast as a sprinting player). */
const BABY_RUNNERS = new Set(["zombie", "husk", "drowned", "zombie_villager", "zombified_piglin"]);
/** The baby flag in a zombie's metadata (index 16 in 1.21, as an ageable mob's). */
const BABY = 16;
/** The swords good enough to stand against one at low health: iron or better. */
export const STAND_SWORDS: ReadonlySet<string> = new Set(["iron_sword", "diamond_sword", "netherite_sword"]);
/** wolf1: a lone wolf stood against with any sword (off: STAND_SWORDS, as for the other fast strikers). */
export const loneFastKnobs = { wolfAnySword: true };

/** Whether `weapon` is good enough to stand against a lone fast striker of this name at low health (7l; wolf1: a wolf, any sword). */
export function standsWith(weapon: string | null, name: string): boolean {
  if (!weapon) return false;
  if (STAND_SWORDS.has(weapon)) return true;
  return loneFastKnobs.wolfAnySword && name === "wolf" && weapon.endsWith("_sword");
}
/** Another hostile this near that can hurt the bot (or a shooter in sight this near) makes it no lone one. */
const LONE_WITHIN = 10;
const SHOOTER_SIGHT = 16;
/** The one stood against is this near at most (the low-health reflex looks within 8). */
const STAND_FROM = 8;
/** It went further than this: no more waiting for it. */
const GONE_BEYOND = 12;

/** Whether this mob is one a flight does not shake (pure on the entity's name and metadata). */
export function fastStriker(entity: { name?: string; metadata?: unknown }): boolean {
  const name = entity.name ?? "";
  if (FAST_STRIKERS.has(name)) return true;
  return BABY_RUNNERS.has(name) && (entity.metadata as unknown[] | undefined)?.[BABY] === true;
}

/**
 * The lone fast striker to stand against at low health (pure for the tests): `hostiles` nearest first; `weapon` the
 * fights' weapon (chooseWeapon); `isFast` fastStriker on the client's entity; `canHurt` whether one can reach the bot
 * soon (in sight or in reach); `shooter` whether one is a shooter seeing the bot. The nearest that can hurt is fast,
 * within 8, and nothing else that can hurt is within 10 (no shooter in sight within 16). Creepers are none of it: their
 * own rules meet them (the flight within 6, the meeting when one fuses). The weapon: standsWith (iron or better; wolf1: a
 * wolf, any sword).
 */
export function loneFastStriker(hostiles: ReadonlyArray<EntityInfo>, weapon: string | null, isFast: (e: EntityInfo) => boolean, canHurt: (e: EntityInfo) => boolean, shooter: (e: EntityInfo) => boolean): EntityInfo | null {
  if (!weapon) return null;
  const able = hostiles.filter((e) => e.name !== "creeper" && e.name !== "ender_dragon" && (canHurt(e) || shooter(e)));
  const first = able[0];
  if (!first || first.distance > STAND_FROM || !isFast(first) || !standsWith(weapon, first.name)) return null;
  const others = able.slice(1).filter((e) => e.distance <= LONE_WITHIN || (shooter(e) && e.distance <= SHOOTER_SIGHT));
  return others.length === 0 ? first : null;
}

/**
 * Stands against `id` (7l): the best sword in hand, the shield up facing it until it is in reach (it comes; the bot
 * does not chase it), then the shield rule (fightMeleeWithShield) until it is dead; again if it leaps out of reach and
 * comes back; at most `ms`. Without a shield in the off hand, the sword on its cooldown as it comes in reach.
 */
export async function standAgainst(ctx: ActionContext, id: number, ms: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  const weapon = chooseWeapon(bot);
  const item = weapon ? bot.inventory.items().find((i) => i.name === weapon) : undefined;
  if (item && bot.heldItem?.name !== weapon) await bot.equip(item, "hand").catch(() => undefined);
  if (carriesShield(bot) && !shieldInOffHand(bot)) await readyShield(bot).catch(() => false);
  const name = bot.entities[id]?.name ?? "it";
  let raised = false;
  let rounds = 0;
  let hits = "";
  const lower = (): void => {
    if (raised) bot.deactivateItem();
    raised = false;
  };
  const dead = (e: Entity | undefined): boolean => !!deathOf(bot, id) || (!!e && isDead(bot, e));
  try {
    while (Date.now() - t0 < ms) {
      const mob = bot.entities[id];
      if (dead(mob)) return `killed the ${name}${hits}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
      if (!mob || mob.isValid === false) return `the ${name} is gone${hits}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
      if (mob.position.distanceTo(bot.entity.position) > GONE_BEYOND) return `the ${name} went off${hits}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
      if (entityInReach(bot, mob).ok) {
        lower();
        rounds += 1;
        const fought = await fightMeleeWithShield(ctx, id, weapon, Math.max(1000, ms - (Date.now() - t0)));
        hits = `; ${fought.text}`;
        if (fought.killed) return `killed the ${name} in ${rounds === 1 ? "one go" : `${rounds} goes`} (${fought.text}); health ${Math.round(health0)} to ${Math.round(bot.health)}`;
        continue;
      }
      // Not in reach yet: facing it, the shield up (its leap and its bite land on the shield), no step toward it.
      await bot.lookAt(mob.position.offset(0, (mob.height ?? 0.9) * 0.6, 0), true).catch(() => undefined);
      if (shieldInOffHand(bot) && !raised) {
        bot.activateItem(true);
        raised = true;
      }
      await sleep(ctx, 50);
    }
    return `the ${name} still alive after ${Math.round(ms / 1000)} s${hits}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
  } finally {
    lower();
  }
}

/** The lone fast striker about the bot now (for the reflexes): the client's entities read for speed. */
export function loneFastAbout(bot: Bot, hostiles: ReadonlyArray<EntityInfo>, canHurt: (e: EntityInfo) => boolean, shooter: (e: EntityInfo) => boolean): EntityInfo | null {
  return loneFastStriker(hostiles, chooseWeapon(bot), (e) => fastStriker((bot.entities[e.id] ?? e) as never), canHurt, shooter);
}
