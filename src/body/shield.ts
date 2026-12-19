import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { normalizeDimension } from "../core/worldState";
import { sleep, type ActionContext } from "./context";
import { shieldAgainst } from "./ghastShield";
import { deathOf, isDead } from "./threats";
import { heldGuard, noteGuard } from "./heldShield";
import { entityInSight } from "./sight";
import { useSlowKnobs, usedHand, usingItem } from "./useSlow";
import { gapKnobs, takeKeptShield } from "./handOver";
import { entityInReach } from "./vanilla";
import { blowLanded, sweepWouldHit } from "./neutralSwing";
import { hitAllowed, sentLookOn } from "./fightLook";
import { withParched } from "./parched";
import { strikeGapMs } from "./pickaxeFight";
import { FAR_SHOT_RANGE, ageAtSpeed, ageAtWay, comesAt, fireballPerceived, fireballWay, noteShotAt, raiseForWalkHit, shotHeard, shotHeardFrom, smallFireballRange, standsForShots, turnToShotHeard, walkHitTicks, walkerOf, type WalkShot, type Walker } from "./farBlaze";
import { arrowShotHeard, arrowShotHeardFrom, drawSeen, projectilePerceived, shotSightKnobs } from "./shotSight";
import { loadedDraws } from "./piglinBolts";
import { leaveTheVines, markVineFight, vineFightKnobs } from "./vineFight";
import { climbPlants } from "./vines";

/**
 * A shield against blaze fireballs (phase 5j). A blaze charges for about 4 s (its flags byte, entity
 * metadata 16, bit 1, on the server: 1 during the charge, 0 between) and sends three small
 * fireballs in it. Measured on the server: a blaze 9 blocks off, 25 s, nine fireballs: no shield 4
 * hits and 6.5 damage; the shield raised towards it 0 hits (`.review-notes/scripts/blazeshield.itest.ts`).
 * A raised shield blocks what comes from the front only, and the hand that holds it up cannot strike.
 */

/** The flags byte of a blaze: bit 1 while it charges (and burns). */
const BLAZE_FLAGS = 16;
/** A charging blaze further off than this is not worth stopping for (its fireballs scatter). */
export const GUARD_RANGE = 24;
const EYE_HEIGHT = 1.62;
const OFF_HAND_SLOT = 45;

export function shieldInOffHand(bot: Bot): boolean {
  return bot.inventory.slots[OFF_HAND_SLOT]?.name === "shield";
}

export function carriesShield(bot: Bot): boolean {
  return shieldInOffHand(bot) || bot.inventory.items().some((i) => i.name === "shield");
}

/** A shield on its way into the off hand, per bot: a second caller waits for it instead of clicking too (5r). */
const readying = new WeakMap<Bot, Promise<boolean>>();

// ---- 26b: in the Nether the shield takes the off hand back --------------------------------------
// z26d (snap-94a8e02d, 2026-12-11, 86.3 to 88.3 min; docs/phases/26b.md): in the Nether with three shields carried, the model ran
// mc.equip("iron_sword", "off-hand") ("temporarily removed shield to prevent the hoglin from pinning us at the ledge"), and the off
// hand held the sword to the death two minutes later. readyShield put a shield into an empty off hand only, so none of its callers
// (5r's guard beside the programs, the shield fight's start) put one back, while carriesShield (the three in the inventory) told every
// rule that one was there: the defend's shield fight at a piglin and a hoglin by the rim over the lava sea with the shield never up
// and no sword in the main hand (the fight takes its weapon from the inventory, not from the off hand: it struck with cobbled
// deepslate), five blows open in 1.5 s, the last one's push over the rim, 7.2 down into the lava. The owner's rule (2026-11-17,
// 2026-11-18): a shield is standard in the Nether. There the shield carried takes the off hand from whatever else is in it (a
// player's swap: that item goes where the shield was), and the shield's events say so once. Elsewhere, and with the knob off
// (SHIELDBACK26B=off: the line), an empty off hand only, as before.
export const shieldBackKnobs = {
  nether: (process.env.SHIELDBACK26B ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 26b (pure): whether readyShield puts a carried shield into the off hand that holds `offHand` (an item's name, null for none): an
 * empty one always (5r); in the Nether one that holds anything else too (shieldBackKnobs.nether); never over a shield.
 */
export function shieldTakesOffHand(offHand: string | null, dimension: string, knob = shieldBackKnobs.nether): boolean {
  if (offHand === null) return true;
  if (offHand === "shield") return false;
  return knob && normalizeDimension(dimension) === "the_nether";
}

/** 26b: the shield's events per bot (watchShieldBreak's report), for the words of a shield put back over another item. */
const shieldReports = new WeakMap<Bot, (text: string) => void>();

/** 26b: the model-facing words of a shield put back into the off hand in place of `item`. */
export function shieldBackWords(item: string): string {
  return `the shield back in the off hand in place of the ${item} (in the Nether the off hand keeps the shield)`;
}

/**
 * The off hand holds the shield when one is carried and the off hand is free (or holds a shield already). 26b: in the Nether also
 * when the off hand holds something else (shieldTakesOffHand).
 */
export async function readyShield(bot: Bot): Promise<boolean> {
  if (shieldInOffHand(bot)) return true;
  const pending = readying.get(bot);
  if (pending) return pending;
  const shield = bot.inventory.items().find((i) => i.name === "shield");
  const held = bot.inventory.slots[OFF_HAND_SLOT]?.name ?? null;
  if (!shield || !shieldTakesOffHand(held, String(bot.game?.dimension ?? ""))) return false;
  const equipped = bot.equip(shield, "off-hand").then(() => {
    const on = shieldInOffHand(bot);
    if (on && held) shieldReports.get(bot)?.(shieldBackWords(held));
    return on;
  });
  readying.set(bot, equipped);
  try {
    return await equipped;
  } finally {
    readying.delete(bot);
  }
}

// ---- 5r: the next shield on at once when the one in the off hand breaks ------------------------
// The owner's rule: 3 shields are the Nether kit, and when the shield in hand breaks the next goes on
// at once, in a fight too, as one quick inventory action (a player's swap). In 5n's runs the one
// shield of the kit wore out in the long lives (B, G, I: 10 and more fireball hits with none left).

/** The server's entity event for an item broken in the off hand (vanilla's equipment-break event; 47 is the main hand). */
export const OFF_HAND_BREAK_EVENT = 48;
/** A shield gone from the off hand this worn (of its 336) broke, whether or not the event was seen. */
const WORN_AT = 300;
/** The break event and the emptied slot belong together this long. */
const BREAK_PAIR_MS = 2000;

/** Whether a shield taken from the off hand broke there (pure, for the tests): the break event just before, or its durability all but spent. */
export function shieldBroke(old: { name?: string; durabilityUsed?: number } | null | undefined, now: { name?: string } | null | undefined, msSinceBreakEvent: number): boolean {
  if (old?.name !== "shield" || now?.name === "shield") return false;
  return msSinceBreakEvent <= BREAK_PAIR_MS || (old.durabilityUsed ?? 0) >= WORN_AT;
}

/** Items whose use the main hand holds (a meal, a bow): a raised hand then is not the shield's. */
function mainHandInUse(bot: Bot): boolean {
  const held = bot.heldItem?.name ?? "";
  return held === "bow" || held === "crossbow" || held === "potion" || held === "milk_bucket" || !!bot.registry.foodsByName?.[held];
}

/**
 * 27c (docs/phases/27c.md; z27c, snap-ea5cfa01, 242.0 min, "fireballed by Blaze" walled in beside the blaze spawner (258, 63,
 * -261) with 4 rods and 16 cooked porkchops): the use of the shield that broke let go when no other shield goes up in its place.
 * The meal before it was cut by a blaze's hit (241.70) and left the porkchop in the main hand; the guard raised the shield, it
 * blocked a fireball at 241.71 and broke, the last one carried. The line read the porkchop in the main hand as a use of that hand
 * (mainHandInUse) and sent no release, and the 1.21.11 server ends no use at a break: its use of the off hand went on with the
 * hand empty (an empty hand is "the same item" as the empty stack it uses, by the game's check of the used hand), and it ignores
 * a use begun while one runs. Both meals of the last 9 s (eat_burning at health 6 and at 2.7) ended "Promise timed
 * out" after mineflayer's 2.5 s: the server never began them. A shield wears only while it blocks, so its break is the server's
 * word that the use was the off hand's: with `release` the use is let go at every break that puts no shield up again, whatever
 * the main hand holds. SHIELDBREAK27C=off: the line (let go only when the shield was read as raised and the main hand held
 * nothing usable).
 */
export const shieldBreakKnobs = { release: (process.env.SHIELDBREAK27C ?? "on").trim().toLowerCase() !== "off" };

/** 27c (pure): whether the use is let go at a shield's break with no shield put up in its place. `raised`: the line's reading (up, and no usable item in the main hand). */
export function releaseAtBreak(raised: boolean, knob = shieldBreakKnobs.release): boolean {
  return knob || raised;
}

/** 29d (lastShield.ts shieldIronKnobs): the bots whose off hand's shield broke since the spawn (watchShieldBreak; forgetShieldBreaks at a death). */
const offHandBreaks = new WeakSet<Bot>();

/** 29d: whether a shield broke in the bot's off hand since its spawn (watchShieldBreak's, while the reflexes run). */
export function shieldBrokeSinceSpawn(bot: Bot): boolean {
  return offHandBreaks.has(bot);
}

/** 29d: a respawn is a fresh start (earlyGear.ts forgetGearFailures): the breaks forgotten. */
export function forgetShieldBreaks(bot: Bot): void {
  offHandBreaks.delete(bot);
}

/**
 * Watches the off hand for a shield that breaks and puts the next carried one there at once; a shield
 * that was up goes up again (the server ends the use with the break; a player's held button raises
 * the new one). `report` hears what happened. Returns the function that stops the watch.
 */
export function watchShieldBreak(bot: Bot, report: (text: string) => void): () => void {
  // 26b: the same report hears a shield readyShield put back over another item in the off hand.
  shieldReports.set(bot, report);
  const unreport = (): void => {
    if (shieldReports.get(bot) === report) shieldReports.delete(bot);
  };
  // A bot without a client or an inventory that emits (the unit tests' fakes): nothing to watch.
  const client = bot._client as unknown as { prependListener?: unknown } | undefined;
  const inventory = bot.inventory as unknown as { on?: unknown } | undefined;
  if (typeof client?.prependListener !== "function" || typeof inventory?.on !== "function") return unreport;
  let breakEventAt = 0;
  let swapping = false;
  const swap = async (wasUp: boolean): Promise<void> => {
    if (swapping) return;
    swapping = true;
    const t0 = Date.now();
    try {
      const next = bot.inventory.items().find((i) => i.name === "shield");
      if (!next) {
        // The client's use flag is the broken shield's: down, so the next raise is a real one. 27c: and the server's use of the
        // emptied off hand let go (releaseAtBreak), else it holds the hand and no meal begins.
        if (releaseAtBreak(wasUp)) bot.deactivateItem();
        report("the shield in the off hand broke; no other shield carried (6 planks and 1 iron ingot at a crafting table make one)");
        return;
      }
      const on = await readyShield(bot).catch(() => false);
      if (on && wasUp) bot.activateItem(true);
      // 27c: none put on (the equip failed): the off hand stays empty, its use let go as above (the line: nothing).
      else if (!on && shieldBreakKnobs.release) bot.deactivateItem();
      const left = bot.inventory.items().filter((i) => i.name === "shield").reduce((n, i) => n + i.count, 0);
      report(on ? `the shield in the off hand broke; the next one put on in ${Date.now() - t0} ms${wasUp ? " and raised" : ""} (${left} more carried)` : "the shield in the off hand broke; the next one could not be put on");
    } finally {
      swapping = false;
    }
  };
  // Before mineflayer's own listener, which clears usingHeldItem on every entity event: whether the
  // shield was up when it broke.
  let upAtBreak = false;
  const onStatus = (packet: { entityId: number; entityStatus: number }): void => {
    if (packet.entityId !== bot.entity?.id || packet.entityStatus !== OFF_HAND_BREAK_EVENT) return;
    breakEventAt = Date.now();
    upAtBreak = bot.usingHeldItem;
  };
  // Up again too while it is wanted: a shot coming, or a mob that strikes or shoots within 3.
  const wanted = (): boolean => {
    try {
      const me = bot.entity.position;
      return shotComing(bot) !== null || Object.values(bot.entities ?? {}).some((e) => e !== bot.entity && !!e.position && e.position.distanceTo(me) <= 3 && shieldKind(e as never) !== "plain");
    } catch {
      return false;
    }
  };
  const onSlot = (slot: number, old: { name?: string; durabilityUsed?: number } | null, now: { name?: string } | null): void => {
    // A death empties the inventory too: no break.
    if (slot !== OFF_HAND_SLOT || old?.name !== "shield" || !(bot.health > 0)) return;
    let used = 0;
    try {
      used = old.durabilityUsed ?? 0;
    } catch {
      // no durability known for it: the break event decides
    }
    const sinceEvent = Date.now() - breakEventAt;
    if (!shieldBroke({ name: old.name, durabilityUsed: used }, now, sinceEvent)) return;
    breakEventAt = 0;
    // 29d: noted for the early gear (earlyGear.ts shieldPlan: with none left after a break, its ingot before the iron pickaxe's).
    offHandBreaks.add(bot);
    const wasUp = ((sinceEvent <= BREAK_PAIR_MS ? upAtBreak : bot.usingHeldItem) || wanted()) && !mainHandInUse(bot);
    void swap(wasUp);
  };
  bot._client.prependListener("entity_status", onStatus);
  bot.inventory.on("updateSlot" as never, onSlot as never);
  return () => {
    unreport();
    bot._client.removeListener("entity_status", onStatus);
    bot.inventory.removeListener("updateSlot" as never, onSlot as never);
  };
}

export function charging(entity: Entity): boolean {
  const flags = (entity as unknown as { metadata?: unknown[] }).metadata?.[BLAZE_FLAGS];
  return typeof flags === "number" && (flags & 1) === 1;
}

function sees(bot: Bot, entity: Entity): boolean {
  const eyes = bot.entity.position.offset(0, EYE_HEIGHT, 0);
  const to = entity.position.offset(0, (entity.height ?? 1.8) / 2, 0);
  const distance = eyes.distanceTo(to);
  if (distance < 0.5) return true;
  return !bot.world.raycast(eyes, to.minus(eyes).normalize(), distance);
}

/**
 * Raises the shield towards the blaze until no blaze in sight charges and no fireball is near (half
 * a second of quiet), at most `maxMs`; turns to the nearest charging blaze as they change. Lowers it
 * at the end. Returns what it did. 14f: `withBursts` false (the fortress tour's shotsOnly), up for a shot in flight or a bow drawn only.
 */
export async function guardWithShield(ctx: ActionContext, maxMs = 6000, yieldWhen?: () => boolean, withBursts = true): Promise<string> {
  const { bot } = ctx;
  if (!(await readyShield(bot))) return "no shield to raise";
  const start = Date.now();
  const startHealth = bot.health;
  let quietSince = 0;
  let raised = false;
  const fireballs = new Set<number>();
  const drawn = new Set<number>();
  const bursts = new Set<number>();
  // 20c3: the blazes' shots heard (farBlaze.ts shotHeard), by when each came. 20c4: the others' (shotSight.ts arrowShotHeard).
  const heardShots = new Set<number>();
  const otherShotsHeard = new Set<number>();
  try {
    while (Date.now() - start < maxMs) {
      // Beside a program: it starts to walk, dig or fight, and the shield comes down for it.
      if (yieldWhen?.()) break;
      // The one rule (shieldKind): up while a projectile is coming at the bot, facing it.
      const threat = shotComing(bot, withBursts);
      const blazeHeard = threat && !isProjectile(threat) ? shotHeardFrom(bot, threat.id) : null;
      const heard = threat && !isProjectile(threat) ? (blazeHeard ?? arrowShotHeardFrom(bot, threat.id)) : null;
      if (blazeHeard) heardShots.add(blazeHeard.t);
      else if (heard) otherShotsHeard.add(heard.t);
      else if (threat) (isProjectile(threat) ? fireballs : threat.name === "blaze" ? bursts : drawn).add(threat.id);
      if (!threat) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince >= quietFor(bot)) break;
      } else {
        quietSince = 0;
        // 20c3: a shot heard: the shield up as the turn toward its sound begins (a player's turn, faceShot). 20c4
        // (shotSightKnobs.raiseAtSound, .raiseAtBlazeSound off; heardTurnOnly): the turn only; the shield up once the projectile
        // is seen and would hit.
        const turnOnly = !!heard && heardTurnOnly(bot, threat);
        if (heard && !raised && !turnOnly) {
          bot.activateItem(true);
          raised = true;
        }
        await faceShot(bot, threat);
        if (!raised && !turnOnly) {
          bot.activateItem(true);
          raised = true;
        }
      }
      await sleep(ctx, 100);
    }
  } finally {
    if (raised) bot.deactivateItem();
  }
  const lost = Math.max(0, Math.round((startHealth - bot.health) * 10) / 10);
  return `shield raised ${((Date.now() - start) / 1000).toFixed(1)} s, ${fireballs.size} projectiles came at it${drawn.size ? `, ${drawn.size} bows drawn at it` : ""}${bursts.size ? `, ${bursts.size} blaze bursts awaited` : ""}${heardShots.size ? `, ${heardShots.size} blaze shots heard` : ""}${otherShotsHeard.size ? `, ${otherShotsHeard.size} shots heard` : ""}, ${lost} health lost`;
}


// nm1 (neutralSwing.ts, docs/phases/nm1.md): the mobs to spare and the sweep's reach (5j, 8o's silverfish, 18l's margin) moved
// to the rule under every hit (vanilla.ts's bot.attack), read here from there: one list.
export { sweepKnobs, sweepWouldHit } from "./neutralSwing";

/**
 * One hit of the sword at `target`; true when made now. With a mob to spare in the sweep's reach the
 * hit is made off the ground: vanilla sweeps only from a hit on the ground, so on the ground it jumps
 * and returns false, and the caller asks again next tick, when the bot is up (a falling hit is a
 * critical as well). Off the ground already (swimming, climbing a ladder, in a jump or a fall) there
 * is no sweep and it strikes at once: no swing waits there on a fall that does not come.
 */
const jumping = new WeakSet<Bot>();

export function strike(bot: Bot, target: Entity): boolean {
  if (!bot.entity.onGround || !sweepWouldHit(bot, target)) {
    letGoOfJump(bot);
    bot.attack(target);
    return true;
  }
  jumping.add(bot);
  bot.setControlState("jump", true);
  return false;
}

/** When a shot last came at each bot whose shield guardStep holds up. */
const guarding = new WeakMap<Bot, number>();

/**
 * One tick of the shield in a fight that keeps none of its own (combat.ts's loop: mc.attack without
 * the shield fight, a blaze hovering out of the sword's reach; 5j, the user's rule: the shield up
 * while a shot comes at the bot, whatever it fights with): up, facing the shot, while one comes and
 * half a second after; down otherwise. Not while the hand draws a bow or eats (one hand in use at a
 * time). True while it is up: the fight's own step waits that tick. 14f: `bursts` false (the fortress tour's shotsOnly), no
 * blaze's burst due: up only for a shot in flight or a bow drawn.
 * wedge2 (wedge.ts shieldOnWalk, docs/phases/wedge2.md): `adopt` (reflexes.ts shieldBeside beside a program's walk): a shield
 * left up by nobody is no other use of the hand: raised for a shot now, the guard takes it as its own (up already, faced to the
 * shot, lowered after its quiet time); off, as before: left to whatever holds it.
 */
const equipping = new WeakSet<Bot>();

export function guardStep(bot: Bot, known?: (e: Entity) => boolean, bursts = true, adopt = false): boolean {
  const since = guarding.get(bot);
  // Carried but not in the off hand (a fight that began before the guard reflex put it there).
  if (!shieldInOffHand(bot) && carriesShield(bot) && !equipping.has(bot)) {
    equipping.add(bot);
    void readyShield(bot)
      .catch(() => false)
      .finally(() => equipping.delete(bot));
  }
  const coming = shieldInOffHand(bot) ? shotComing(bot, bursts, known) : null;
  const now = Date.now();
  // 20c4 (heardTurnOnly: a blaze's shot heard by default, an arrow's with shotSightKnobs.raiseAtSound off): a shot heard is
  // turned to only (faceShot); the shield up once the projectile is seen and would hit, as any other projectile; one up already
  // for a shot seen stays its quiet time.
  if (coming && heardTurnOnly(bot, coming)) {
    if (since !== undefined || !bot.usingHeldItem) void faceShot(bot, coming);
    if (since !== undefined && now - since < quietFor(bot)) return true;
    endGuard(bot);
    return false;
  }
  if (coming) {
    // The hand in use by something else (a bow drawn, a meal): left to it. wedge2: a shield left up by nobody (`adopt`) is taken.
    if (since === undefined && bot.usingHeldItem && !adopt) return false;
    // 20c3: a shot heard turned to as a player turns (faceShot); else the look as before.
    void faceShot(bot, coming);
    if (!bot.usingHeldItem) bot.activateItem(true);
    guarding.set(bot, now);
    return true;
  }
  if (since !== undefined && now - since < quietFor(bot)) return true;
  endGuard(bot);
  return false;
}

/**
 * How long the shield stays up after the last shot came: half a second, a second and a half among
 * two or more shooters within 16 (5l: in the server test with four blazes round the bot, fireballs
 * hit in the guard's short drops between bursts, the next one raised too late for the shield's 5
 * ticks).
 */
function quietFor(bot: Bot): number {
  const me = bot.entity.position;
  let shooters = 0;
  for (const e of Object.values(bot.entities)) {
    if (e.position && shieldKind(e as never) === "projectile" && e.position.distanceTo(me) <= 16) shooters += 1;
    if (shooters >= 2) return 1500;
  }
  return 500;
}

/** 15l: whether the shield is up by guardStep's raise (the guard beside a program, or a fight's own guard step). */
export function guardUp(bot: Bot): boolean {
  return guarding.has(bot);
}

/** Forgets a shield guardStep raised without lowering it: another use of the hand (a meal, a block) took over. */
export function forgetGuard(bot: Bot): void {
  guarding.delete(bot);
}

/** Lowers a shield guardStep raised (and only that). */
export function endGuard(bot: Bot): void {
  if (!guarding.has(bot)) return;
  guarding.delete(bot);
  bot.deactivateItem();
}

/** Lets go of a jump strike() set (and only that). */
export function letGoOfJump(bot: Bot): void {
  if (!jumping.has(bot)) return;
  jumping.delete(bot);
  bot.setControlState("jump", false);
}

/** 11p: what a shield fight takes besides (fightMeleeWithShield). */
export interface MeleeShieldOptions {
  /**
   * 11p: once after each swing at hand, back on the ground (the window before the next blow): the rim's fence where a
   * hoglin's blocked blows push the bot over a deadly edge (rimFence.ts guardTheRim); its words, "" when it did nothing.
   */
  rimGuard?: () => Promise<string>;
  /**
   * 12r (z11l-s5): another mob that struck the bot lately and is at hand now (chaseStriker.ts strikerAtHand, not the one
   * fought), or null: the fight ends at once for it ("struck from aside"), `aside` its id, for the caller to fight it first.
   */
  aside?: () => { id: number; name?: string } | null;
  /**
   * settle1 (enderAside.ts): the mob's swing just before the fight began (fight_close gone on with an enderman at hand from its
   * swing): its window open from it, as for a swing seen in the fight. Unset: none, as before.
   */
  swungAt?: number;
  /**
   * 13d: while this holds for the mob fought, no blow is struck by the quiet rule (QUIET_SWING_MS): the sword only in the window
   * after its swing, the shield up when its next blow comes (rimFence.ts holdForTheBlow: a hoglin whose open blow carries the
   * bot over a deadly edge).
   */
  holdForBlow?: (mob: Entity) => boolean;
  /**
   * 13s: whether the sword waits in the window after `mob`'s swing too, the swings at hand by entity (`swings`): another hoglin
   * at hand at a deadly edge that has not swung in the window may strike any moment (rimFence.ts pairWaitFor).
   */
  pairWait?: (mob: Entity, swings: ReadonlyMap<number, number>) => boolean;
  /**
   * drw1 (waterThreats.ts drownedStrikeKnobs.cornered, the owner's word of 2026-12-08; only 8f's cornered fight with a drowned
   * passes it): the mob struck on the weapon's cooldown from the first moment in reach, never after its swing first (no zombie
   * window, no wait for a swing on the shield).
   */
  onCooldown?: boolean;
  /** drw1 (drownedStrikeKnobs.shield): false, the shield stays down through the fight (no raise between the strokes). */
  shieldBetween?: boolean;
  /**
   * gap1 (handOver.ts gapKnobs.keepShield; tobycm1 run 42): asked as a fight that was not cut ends with the mob alive and the
   * shield up: true, the shield stays up for the reaction after it (the caller's defend; reflexes.ts dropKeptShield lowers it
   * when no defend takes it). Before, every end lowered it, the piglins at hand, and a shield raised again blocks only 5 ticks on.
   */
  keepUp?: () => boolean;
  /**
   * cell1 (ownCell.ts, docs/phases/cell1.md; only the fight in the bot's own cell passes it): the look left as it is while the
   * look the server has meets the mob's box (fightLook.ts sentLookOn), turned to it only when it does not. With the mob's box
   * round the bot's eyes the reach's point jumps with every step of either, the look turned to it each 50 ms never settled, and
   * xh2's gate held each blow for its GATE_WAIVE_MS: a sword's blows came 0.95 s apart, not 0.65 (cell1.itest.ts, the first job).
   */
  steadyLook?: boolean;
}
/** 11p: the rim guard runs this soon after the mob's swing at most (a hoglin strikes every 40 ticks)... */
const RIM_GUARD_MS = 1000;
/** 11p: ...and this long after it at least (its blow's push comes a tick or two after the swing: the fence from where it lands). */
const RIM_GUARD_AFTER_MS = 150;

/** A melee mob in reach that has not swung for this long is struck anyway (6k). */
const QUIET_SWING_MS = 1500;
/**
 * 7s, the zombie kind's window (shieldedPlain): a zombie strikes every 20 ticks when it is within its reach (its attack
 * box, its own grown 0.83 sideways: about 1.4 across centre to centre; PLAIN_REACH_ACROSS with a margin), at once when
 * it comes back into it with the time up. So the shield comes down only while none of them at hand can strike: each
 * that is within its reach swung less than SWUNG_WITHIN ago (its next blow a third of a second off at least), the rest
 * out of their reach; a zombie still 2 off is struck as it comes (its blow does not reach yet). One that has not swung
 * for PLAIN_QUIET_MS within its reach is struck anyway.
 */
export const PLAIN_REACH_ACROSS = 2;
export const SWUNG_WITHIN = 700;
const PLAIN_QUIET_MS = 3000;

/**
 * drip1 (docs/phases/drip1.md): 7s's quiet rule ("one that has not swung for 3 s within its reach is struck anyway") for every
 * zombie at hand, not only the one fought. pc2-04 died at 3729 s in a stalagmite pocket in full iron with 40 meals: a third
 * zombie stood on a ledge 1.5 across and 1 up behind a stalagmite for 65 s, 4 cm short of its reach, and never swung; within
 * PLAIN_REACH_ACROSS and the heights, it held the window shut while the two in the bot's cell swung every second (the fought
 * one's own quiet never came). The bot struck 3 blows in its last 70 s, the last at 43.8 s before the death in the moment the
 * ledge's zombie stepped 2.8 across. Here a zombie that has stood in that band for PLAIN_QUIET_MS without a swing counts as
 * out of its reach, as the one fought does; it is in it again by its next swing, or anew once it has left the band and come
 * back. Off (DRIP1=off): the line, the quiet of the one fought alone.
 */
export const plainQuietKnobs = { others: (process.env.DRIP1 ?? "on").trim().toLowerCase() !== "off" };

/** drip1: within a zombie's reach by 7s's measure (plainWindow's band): across and the heights. */
function inPlainBand(m: { across: number; dy: number }): boolean {
  return m.across <= PLAIN_REACH_ACROSS && m.dy > -2 && m.dy < 1.8;
}

/**
 * Whether the shield may come down for a blow at a zombie (7s, pure): `mobs` those of the zombie kind at hand (the one
 * fought among them), each with how far across, its feet's height over the bot's and when it last swung (0: not seen);
 * drip1: `near` since when it has been within its reach (inPlainBand) without leaving it (absent: not known, as before).
 */
export function plainWindow(mobs: ReadonlyArray<{ across: number; dy: number; swung: number; near?: number }>, now: number, quietOthers = plainQuietKnobs.others): boolean {
  // Its box's height is its reach up and down (7h): 2 under the bot's feet, or over the bot's head (1.8), it reaches not.
  // drip1: one that stood within its reach PLAIN_QUIET_MS without a swing reaches not either (a zombie strikes every 20 ticks).
  return mobs.every((m) => !inPlainBand(m) || now - m.swung < SWUNG_WITHIN || (quietOthers && m.near !== undefined && now - Math.max(m.swung, m.near) > PLAIN_QUIET_MS));
}

/**
 * A melee mob in sword reach (a wither skeleton) fought with the shield (5j): the shield up while it
 * winds up; right after its swing (mineflayer's entitySwingArm) the shield comes down for one hit of
 * the sword, then up again. A swing into the raised shield does no harm from the front. Returns
 * whether it died; gives up after `timeoutMs` or when it is out of reach for 2 s.
 */
export async function fightMeleeWithShield(ctx: ActionContext, mobId: number, weapon: string | null, timeoutMs = 15000, plainKind: (entity: { name?: string; heldItem?: { name?: string } | null }) => boolean = shieldedPlain, options: MeleeShieldOptions = {}): Promise<{ killed: boolean; text: string; aside?: number }> {
  const { bot } = ctx;
  const notes: string[] = [];
  const said = (r: { killed: boolean; text: string; aside?: number }): { killed: boolean; text: string; aside?: number } => (notes.length > 0 ? { ...r, text: `${r.text}; ${notes.join("; ")}` } : r);
  await readyShield(bot);
  if (weapon) {
    const item = bot.inventory.items().find((i) => i.name === weapon);
    if (item && bot.heldItem?.name !== weapon) await bot.equip(item, "hand");
  }
  let theirSwing = options.swungAt ?? 0;
  let guardedSwing = 0;
  // 7s: every swing at hand, for the zombie kind's window (plainWindow).
  const swings = new Map<number, number>();
  // drip1: since when each zombie at hand has been within its reach (plainAtHand keeps it), for the window's quiet rule.
  const band = new Map<number, number>();
  // 8f: `plainKind` the mobs fought by the zombie kind's window (plainWindow): the zombie kind, or a drowned the bot cannot
  // run from (waterThreats.ts fightCornered: a drowned is a zombie, a blow every 20 ticks).
  const plain = plainKind((bot.entities[mobId] ?? {}) as never);
  const onSwing = (entity: Entity): void => {
    swings.set(entity.id, Date.now());
    if (entity.id === mobId) theirSwing = Date.now();
  };
  bot.on("entitySwingArm", onSwing);
  const start = Date.now();
  // gap1 (gapKnobs.keepShield): a shield the defend before left up (keepUp) is this fight's, its block's 5 ticks already run.
  let raised = takeKeptShield(bot) && gapKnobs.keepShield && usingItem(bot) && usedHand(bot) === "off" && shieldInOffHand(bot);
  // drw1: whether the shield came up at all (the words of a fight on the cooldown).
  let raisedOnce = false;
  // gap1: the end by a kill (no shield kept: the loot's walk after it, 10g).
  let killed = false;
  let ourSwing = 0;
  let hits = 0;
  let outOfReachSince = 0;
  const raise = (): void => {
    if (!raised && shieldInOffHand(bot)) {
      bot.activateItem(true);
      raised = true;
      raisedOnce = true;
    }
  };
  const lower = (): void => {
    if (raised) {
      bot.deactivateItem();
      raised = false;
    }
  };
  try {
    while (Date.now() - start < timeoutMs) {
      const mob = bot.entities[mobId];
      if (deathOf(bot, mobId) || (mob && isDead(bot, mob))) killed = true;
      if (killed) return said({ killed: true, text: `killed it with ${hits} hits, ${options.onCooldown ? `on the cooldown${raisedOnce ? ", the shield between the strokes" : ""}` : "the shield between its swings"}` });
      if (!mob || mob.isValid === false) return said({ killed: false, text: `it is gone after ${hits} hits` });
      // 12r: another's blow from aside (the caller's `aside`): ended for it.
      const other = options.aside?.();
      if (other && other.id !== mobId) return said({ killed: false, text: `${other.name ?? "another"} struck from aside after ${hits} hits`, aside: other.id });
      const reach = entityInReach(bot, mob);
      if (reach.ok) outOfReachSince = 0;
      else outOfReachSince ||= Date.now();
      if (outOfReachSince && Date.now() - outOfReachSince > 2000) return said({ killed: false, text: `it went out of reach after ${hits} hits` });
      // 6k: an enderman out of reach is looked at by its feet: 0.8 of its height (2.3) is within its eyes'
      // cone (2.55; 6.4 degrees at 4 blocks), and an angry one looked in the eyes stands still where it is
      // (6k's server tests: three shield fights ended with one standing 4 off, out of reach, for 8 s).
      const lookY = mob.name === "enderman" ? 0.1 : (mob.height ?? 1.8) * 0.8;
      // 28a (heldShield.ts, docs/phases/28a.md): an enderman's blow that nm1's crosshair holds (a mob to spare before it, no part of
      // it free) is not tried: no lower, no jump, no count; the shield up and faced toward the endermen that strike, until it is free.
      const held = heldGuard(bot, mob, reach.ok);
      if (!(options.steadyLook === true && !held && reach.ok && sentLookOn(bot, mob))) await bot.lookAt(held ? held.face : reach.ok ? reach.point : mob.position.offset(0, lookY, 0), true);
      // 11p: the rim guard (rimFence.ts) once a swing at hand (its own or another's: a second hoglin's push adds up too), back
      // on the ground after its push, within RIM_GUARD_MS of it (a hoglin's next blow two seconds off): the fence where their
      // blocked blows push the bot over a deadly edge. The sword's hit in the window comes first (below, in the push's air time).
      // Nothing to do (no hoglin at hand, its push clear): the shield as it was.
      const lastSwing = Math.max(theirSwing, ...swings.values());
      const sinceSwing = Date.now() - lastSwing;
      if (options.rimGuard && lastSwing > guardedSwing && sinceSwing >= RIM_GUARD_AFTER_MS && sinceSwing < RIM_GUARD_MS && bot.entity.onGround) {
        guardedSwing = lastSwing;
        const words = await options.rimGuard();
        if (words) {
          // The guard's clicks and step handled the shield (down for the clicks): the fight's own state down too.
          // 13d: not after a guard that only read (rimGuardOnlyRead: the shield as the fight had it). Lowered here for nothing, it
          // came up again a quarter second late (12t's shore drill on 13d's 3aa529c: a far mob's swing at 12.98 s woke the guard,
          // which found no fence and no stand; the hoglin's blow at 13.33 s open, the bot over the rim into the lava).
          // 16h: a shield the guard's step back in kept up (rimGuardKeptUp) stays up, the fight's own state with it.
          if (rimGuardKeptUp(words, bot.usingHeldItem)) raised = true;
          else if (!rimGuardOnlyRead(words)) lower();
          if (!notes.includes(words)) notes.push(words);
          continue;
        }
      }
      // Its swing just came: a window of about a second before the next. Without a shield, swing on cooldown.
      // 6k: one that has not swung for QUIET_SWING_MS in reach does not strike (an enderman stood still by
      // a look, one that cannot reach the bot): the sword then too (6k's server test: an enderman lived
      // through 30 s of a raised shield, never struck at).
      const quiet = Date.now() - Math.max(theirSwing, start);
      // drw1 (`onCooldown`): a drowned in the water struck on the cooldown, its swing never waited for.
      const window = options.onCooldown === true || !shieldInOffHand(bot) || (plain ? plainWindow(plainAtHand(bot, mob, swings, plainKind, band), Date.now()) || quiet > PLAIN_QUIET_MS : (Date.now() - theirSwing < 700 && !(options.pairWait?.(mob, swings) ?? false)) || (quiet > QUIET_SWING_MS && !(options.holdForBlow?.(mob) ?? false)));
      // 20e3 (pickaxeFight.ts pickaxeFightKnobs.charge): a pickaxe's strike at its full charge (850 ms), a sword's at 650 as before.
      const due = reach.ok && window && Date.now() - ourSwing >= strikeGapMs(weapon);
      if (held) {
        letGoOfJump(bot);
        if (Date.now() - ourSwing > 150) raise();
        noteGuard(bot, mob, held, due);
      } else if (due && hitAllowed(bot, mob)) {
        lower();
        const asked = Date.now();
        if (strike(bot, mob)) {
          ourSwing = Date.now();
          // 28a2 (neutralSwing.ts blowLanded): a blow that went to the one in front, hostile to the bot, is no hit on this one.
          if (blowLanded(bot, mob.id, asked)) hits += 1;
        }
      } else if (due) {
        // xh2 (fightLook.ts hitAllowed): the hit held a tick or two for the look (the lookAt above sends it); the shield as it is.
      } else if (Date.now() - ourSwing > 150 && options.shieldBetween !== false) {
        raise();
      }
      await sleep(ctx, 50);
    }
    return said({ killed: false, text: `it still lives after ${hits} hits` });
  } finally {
    bot.removeListener("entitySwingArm", onSwing);
    letGoOfJump(bot);
    // gap1: kept up where the fight ended by its own rule (not cut, not a kill) with the threat at the bot (the caller's keepUp).
    if (!(raised && !killed && !ctx.signal.aborted && options.keepUp?.() === true)) lower();
  }
}

/**
 * 13d: whether the rim guard's words (rimFence.ts guardTheRim) say it only read, the shield untouched: 11p's "no fence (...)" or
 * "no blocks for a fence", then 10z's "no stand within" or nothing, no fence's clicks (the shield down for them), no step or walk
 * of 10z's and no step back in of 13d's (down at their end). Anything else, the shield as the guard left it: down. Pure.
 * 19d4: nor the way back walked (rimFence.ts wayBackInWindow, "back the way it came to (": the shield down for the walk).
 */
export function rimGuardOnlyRead(words: string): boolean {
  return /: no fence \(|: no blocks for a fence/.test(words) && !/fenced it with|no block of the fence went in|(stepped|walked) to \(|did not get there|back into \(|back the way it came to \(/.test(words);
}

/**
 * 16h (docs/phases/16h.md): whether the shield fight keeps its shield up after the rim guard's words: 13d's step back into the
 * cell ("back into (", rimFence.ts toTheMiddle), no fence's clicks and no step or walk of 10z's, and the shield still up (`up`:
 * the client's flag, useSlow.ts; the step kept it, guardTheRim). At the pace of a raised shield (15l) the step's end comes
 * near the hoglin's next blow (some 2 s after the last); lowered there and raised again, its quarter second was still running
 * when the blow came: open, the bot thrown off the rim (rimBack12t). With useSlowKnobs.centre off: never (the line, lowered as
 * 13d had it). Pure.
 */
export function rimGuardKeptUp(words: string, up: boolean, on = useSlowKnobs.on && useSlowKnobs.centre): boolean {
  return on && up && /back into \(/.test(words) && !/fenced it with|no block of the fence went in|(stepped|walked) to \(|did not get there/.test(words);
}

/**
 * 7s: the zombie kind within 4 of the bot (the one fought among them), for plainWindow. drip1: `band` the fight's own record of
 * since when each has been within its reach (inPlainBand), kept here: set as one comes into it, dropped as it leaves.
 */
function plainAtHand(bot: Bot, fought: Entity, swings: ReadonlyMap<number, number>, kind: (entity: { name?: string }) => boolean = shieldedPlain, band?: Map<number, number>): Array<{ across: number; dy: number; swung: number; near?: number }> {
  const me = bot.entity.position;
  const now = Date.now();
  const near = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && (e === fought || (kind(e as never) && !isDead(bot, e))) && e.position.distanceTo(me) <= 4);
  const mobs = near.map((e) => {
    const m: { across: number; dy: number; swung: number; near?: number } = { across: Math.hypot(e.position.x - me.x, e.position.z - me.z), dy: e.position.y - me.y, swung: swings.get(e.id) ?? 0 };
    if (band) {
      if (inPlainBand(m)) {
        if (!band.has(e.id)) band.set(e.id, now);
        m.near = band.get(e.id);
      } else band.delete(e.id);
    }
    return m;
  });
  if (band) for (const id of [...band.keys()]) if (!near.some((e) => e.id === id)) band.delete(id);
  return mobs;
}

/**
 * The shield by mob kind, the body's one rule (5j, the user's rule):
 * - "melee": a mob that strikes hard at hand (a wither skeleton, a hoglin, a zoglin, an enderman, a
 *   zombified piglin, a piglin with a sword): the shield up; as soon as its blow lands on it (its
 *   swing), down for one hit of the sword; again until it is dead.
 * - "projectile": a mob that shoots (a blaze, a skeleton, a stray, a bogged, a pillager, a ghast, a
 *   piglin with a crossbow): the shield up while a projectile is coming at the bot, the sword (or
 *   the bow) while none is.
 * - "plain": anything else (a zombie and the like): a few direct hits kill it, no shield.
 * - "axe": a mob with an axe (a piglin brute, a vindicator): its hit disables a shield for 5 s, so
 *   the shield is not relied on.
 */
export type ShieldKind = "melee" | "projectile" | "plain" | "axe";
const SHIELD_MELEE = new Set(["wither_skeleton", "hoglin", "zoglin", "enderman", "zombified_piglin", "piglin"]);
// 17c (parched.ts): the parched a shooter too (parchedKnobs.shooter).
const PROJECTILE_MOBS = withParched(["blaze", "skeleton", "stray", "bogged", "pillager", "ghast"]);
const AXE_MOBS = new Set(["piglin_brute", "vindicator"]);
const PROJECTILES = new Set(["arrow", "spectral_arrow", "small_fireball", "fireball", "trident"]);

export function shieldKind(entity: { name?: string; heldItem?: { name?: string } | null; equipment?: Array<{ name?: string } | null | undefined> }): ShieldKind {
  const name = entity.name ?? "";
  const held = entity.heldItem?.name ?? entity.equipment?.[0]?.name ?? "";
  if (AXE_MOBS.has(name) || held.endsWith("_axe")) return "axe";
  if (name === "piglin" && held === "crossbow") return "projectile";
  // 5s: a drowned with a trident throws it (5p's r1 R168: "impaled by Drowned" at 3,726 s, three throws of 4.5 in 30 s).
  if (name === "drowned" && held === "trident") return "projectile";
  if (PROJECTILE_MOBS.has(name)) return "projectile";
  if (SHIELD_MELEE.has(name)) return "melee";
  return "plain";
}

/**
 * Each projectile's last position update and the velocity between its last two, per bot. A blaze's
 * small fireball comes with no velocity (0 until it has passed the bot), and its position arrives every
 * 3 to 8 ticks (5j, the probe on the server): the velocity is kept between updates, for up to 1 s.
 */
const lastSeen = new WeakMap<Bot, Map<number, { x: number; y: number; z: number; t: number; v: { x: number; y: number; z: number } | null }>>();

/** The projectile's velocity in blocks per tick: the packet's, else from its last two position updates. */
function velocityOf(bot: Bot, e: Entity): { x: number; y: number; z: number } {
  const v = e.velocity;
  if (v && Math.hypot(v.x, v.y, v.z) >= 0.05) return v;
  let seen = lastSeen.get(bot);
  if (!seen) lastSeen.set(bot, (seen = new Map()));
  const now = Date.now();
  const before = seen.get(e.id);
  const { x, y, z } = e.position;
  if (!before || before.x !== x || before.y !== y || before.z !== z) {
    const ticks = before ? (now - before.t) / 50 : 0;
    const estimate = before && ticks >= 0.5 && ticks <= 30 ? { x: (x - before.x) / ticks, y: (y - before.y) / ticks, z: (z - before.z) / ticks } : null;
    seen.set(e.id, { x, y, z, t: now, v: estimate });
    if (seen.size > 200) for (const [id, s] of seen) if (now - s.t > 5000) seen.delete(id);
    return estimate ?? { x: 0, y: 0, z: 0 };
  }
  return before.v && now - before.t <= 1000 ? before.v : { x: 0, y: 0, z: 0 };
}

/** Whether the entity is a projectile the shield is raised against. */
export function isProjectile(entity: { name?: string }): boolean {
  return !!entity.name && PROJECTILES.has(entity.name);
}

const tracked = new WeakSet<Bot>();

/** 20c2: each small fireball's spawn seen (its place, when) and its last place and when it came, per bot: for farBlaze.ts walkHitTicks. */
interface FireballSeen {
  x: number;
  y: number;
  z: number;
  t: number;
  last: { x: number; y: number; z: number; t: number };
}
const spawns = new WeakMap<Bot, Map<number, FireballSeen>>();

/**
 * 20c2 (farBlaze.ts `hitsOnly`): the small fireball now for walkHitTicks: its way from `v`, its age by its way since its spawn
 * (seen at its spawn: within 40 always, its tracking reaches 64) or else by its speed, its place brought on from its last update
 * to now along its way at the speed of its age (its place comes every few ticks).
 */
export function walkShotOf(bot: Bot, e: Entity, v: { x: number; y: number; z: number }, now = Date.now()): WalkShot {
  const speed = Math.hypot(v.x, v.y, v.z);
  const dir = { x: v.x / speed, y: v.y / speed, z: v.z / speed };
  const { x, y, z } = e.position;
  const spawn = spawns.get(bot)?.get(e.id);
  const updated = spawn && spawn.last.x === x && spawn.last.y === y && spawn.last.z === z ? spawn.last.t : now;
  const ageThen = spawn ? ageAtWay((x - spawn.x) * dir.x + (y - spawn.y) * dir.y + (z - spawn.z) * dir.z) : ageAtSpeed(speed);
  const age = ageThen + Math.max(0, now - updated) / 50;
  const on = fireballWay(age) - fireballWay(ageThen);
  return { at: { x: x + dir.x * on, y: y + dir.y * on, z: z + dir.z * on }, dir, age };
}

/**
 * Follows every projectile's position updates as they arrive (once per bot), so its course is known
 * at its first update whoever asks: the reflexes look every 250 ms, a fireball crosses 9 blocks in
 * about 0.8 s (5j, the server test: seen only from 4 blocks, too late for the shield's 5 ticks).
 */
export function trackProjectiles(bot: Bot): void {
  if (tracked.has(bot)) return;
  tracked.add(bot);
  const note = (e: Entity): void => {
    if (isProjectile(e) && e.position) velocityOf(bot, e);
  };
  // 20c2: each small fireball's spawn and its places as they come.
  const born = spawns.get(bot) ?? new Map<number, FireballSeen>();
  spawns.set(bot, born);
  bot.on("entitySpawn", (e: Entity) => {
    if (e.name !== "small_fireball" || !e.position) return;
    const t = Date.now();
    const { x, y, z } = e.position;
    born.set(e.id, { x, y, z, t, last: { x, y, z, t } });
    if (born.size > 200) for (const [id, b] of born) if (t - b.t > 10_000) born.delete(id);
  });
  bot.on("entityMoved", (e: Entity) => {
    const b = e.name === "small_fireball" && e.position ? born.get(e.id) : undefined;
    if (b && (b.last.x !== e.position.x || b.last.y !== e.position.y || b.last.z !== e.position.z)) b.last = { x: e.position.x, y: e.position.y, z: e.position.z, t: Date.now() };
  });
  bot.on("entitySpawn", note);
  bot.on("entityMoved", note);
  // 5x: when each blaze's charge began (its flags byte, metadata 16), for its burst's moment.
  const charges = chargesOf(bot);
  const watchCharge = (e: Entity): void => {
    if (e.name !== "blaze") return;
    if (!charging(e)) charges.delete(e.id);
    else if (!charges.has(e.id)) charges.set(e.id, Date.now());
  };
  // A blaze charging already when first seen: its charge's start is not known.
  bot.on("entitySpawn", (e: Entity) => {
    if (e.name === "blaze" && charging(e)) charges.set(e.id, 0);
  });
  bot.on("entityUpdate", watchCharge);
  bot.on("entityGone", (e: Entity) => {
    charges.delete(e.id);
    born.delete(e.id);
  });
}

/** Each blaze's charge start (epoch ms; 0 when it charged already when first seen), per bot. */
const chargeStarts = new WeakMap<Bot, Map<number, number>>();
function chargesOf(bot: Bot): Map<number, number> {
  let m = chargeStarts.get(bot);
  if (!m) chargeStarts.set(bot, (m = new Map()));
  return m;
}

/**
 * A blaze's burst (the game's blaze attack): the charge flag set, 60 ticks later the first of three
 * small fireballs, 6 ticks apart, the flag cleared 6 ticks after the third. A blaze 3 to 5 off puts its
 * fireball on the bot in 5 or 6 ticks, before its second position update gives the client a course and
 * about as fast as a shield comes up (5 ticks): in 5r's arena runs 70 of 125 fireball hits came from a
 * blaze within 5, the shield down in 39 of them and "up" too late in the rest. So the shield goes up
 * for the burst, a little before its first shot (5x: the guard's timing).
 */
export const BURST_AFTER_MS = 2650;
/** A charging blaze this near in sight is guarded against at its burst (5x); farther fireballs are seen coming. */
export const BURST_RANGE = 10;

// ---- 11y: the rim watch (blazeRim.ts) ----------------------------------------------------------------------------
// z11c-s2r2: a blaze 21 off and 11 up, the bot on a stand where its fireball's open hit carried it over the edge into the lava.
// A projectile is looked at within SHOT_RANGE and a blaze's burst within BURST_RANGE: the guard saw the fireball 8.4 off, the
// shield up 0.25 s before the hit, not yet blocking. While the reflexes find such a stand (blazeAtRim), they mark the bot
// (watchRim) and the guard looks farther: a small fireball within RIM_SHOT_RANGE (it spawns at the blaze, its course known
// from the spawn's motion since 10n), a blaze's burst within RIM_BLAZE_RANGE.

/** A projectile in flight this near is looked at (incomingProjectile). */
export const SHOT_RANGE = 12;
/**
 * 11y: a blaze in sight this near is read for the rim watch (blazeRim.ts), and its burst guarded against while the watch holds:
 * a blaze fires at what it follows within 48; z11c's was 23.9 off, the tower's top under the stand 24.6 (the drill's step there
 * with the watch at 24: the next fireball seen 9 off, its hit threw the bot 8 down onto the islet).
 */
export const RIM_BLAZE_RANGE = 32;
/** 11y: a small fireball this near is looked at while the rim watch holds (a blaze's spawns at the blaze, up to RIM_BLAZE_RANGE off). */
export const RIM_SHOT_RANGE = 40;

const rimWatches = new WeakMap<Bot, { until: number; range: number }>();

/**
 * 11y: the rim watch on for this bot until `until` (epoch ms; the reflexes renew it each tick while the stand holds). 29a
 * (blazeRim.ts farRimKnobs.far): `range`, its blaze's burst read this far (RIM_BLAZE_RANGE, or RIM_FAR_RANGE for a blaze beyond
 * it that shot at the bot).
 */
export function watchRim(bot: Bot, until: number, range = RIM_BLAZE_RANGE): void {
  rimWatches.set(bot, { until, range });
}

/** 11y: whether the rim watch holds for this bot now. */
export function rimWatched(bot: Bot, now = Date.now()): boolean {
  return (rimWatches.get(bot)?.until ?? 0) > now;
}

/** 29a: how far a blaze's burst is read while the rim watch holds (RIM_BLAZE_RANGE as 11y, or the watch's own range). */
function rimBurstRange(bot: Bot): number {
  return Math.max(RIM_BLAZE_RANGE, rimWatches.get(bot)?.range ?? RIM_BLAZE_RANGE);
}

/**
 * 10c: how long the blaze `id` has charged (ms; Infinity when it charged already when first seen), null when it is not
 * charging or not followed (trackProjectiles). Read only, for the jump's watch (jumps.ts).
 */
export function chargeAge(bot: Bot, id: number, now = Date.now()): number | null {
  const since = chargeStarts.get(bot)?.get(id);
  if (since === undefined) return null;
  return since === 0 ? Infinity : now - since;
}

/**
 * The nearest blaze in sight within BURST_RANGE whose burst is due now (its charge 2.65 s old or more, or of unknown age), or null.
 * 11y: within RIM_BLAZE_RANGE while the rim watch holds. 29a: within the watch's range (RIM_FAR_RANGE for a far blaze that shot).
 */
export function burstDue(bot: Bot, now = Date.now(), known?: (e: Entity) => boolean): Entity | null {
  const charges = chargeStarts.get(bot);
  if (!charges || charges.size === 0) return null;
  // 29a: the rim watch's own range (a far blaze that shot at the bot, blazeRim.ts farRimKnobs.far).
  const range = rimWatched(bot, now) ? rimBurstRange(bot) : BURST_RANGE;
  let best: Entity | null = null;
  let bestDistance = Infinity;
  for (const [id, since] of charges) {
    const e = bot.entities[id];
    if (!e?.position || !charging(e)) continue;
    if (since !== 0 && now - since < BURST_AFTER_MS) continue;
    const distance = e.position.distanceTo(bot.entity.position);
    if (distance > range || distance >= bestDistance || !sees(bot, e) || (known && !known(e))) continue;
    // 20c4 (shotSight.ts shotSightKnobs.draws): in the vanilla profile its charge (the flame-up) only from a blaze in the view.
    if (!drawSeen(bot, e)) continue;
    best = e;
    bestDistance = distance;
  }
  return best;
}

// Not a drowned (5s): it raises its trident (the hand-active flag) for as long as it goes after its
// target, not before a throw; counted as a draw, the guard held the shield up for 6 s at a time in the
// server test while the bot sank, again and again. Its trident is met in flight (incomingProjectile).
/** Mobs that draw a bow or charge a crossbow before the shot, the hand-active flag set meanwhile. */
// 17c (parched.ts): the parched draws its bow as a skeleton does (parchedKnobs.shooter).
const DRAWING_MOBS = withParched(["skeleton", "stray", "bogged", "pillager", "piglin"]);
const DRAW_RANGE = 16;

/**
 * A mob within 16 in sight drawing its bow (or charging a crossbow) at the bot: the living-entity flags
 * (metadata 8) have bit 1 set while it uses its item, for at least 20 ticks before a skeleton looses.
 * An arrow then takes about 5 ticks over 8 blocks, less than the shield's 5 ticks to come up (5j, the
 * server test: the skeleton's arrow hit before the guard saw it), so a player raises it at the draw.
 */
export function drawingAt(bot: Bot, seen: (entity: Entity) => boolean = (e) => entityInSight(bot, e, undefined, DRAW_RANGE + 2)): Entity | null {
  let best: Entity | null = null;
  let bestDistance = Infinity;
  for (const e of Object.values(bot.entities)) {
    if (!e.name || !DRAWING_MOBS.has(e.name) || !e.position || e === bot.entity) continue;
    if (e.name === "piglin" && shieldKind(e as never) !== "projectile") continue;
    const flags = (e.metadata as unknown[] | undefined)?.[8];
    // bows3 (piglinBolts.ts piglinBoltKnobs.loaded): a hostile piglin's crossbow held loaded (after its charge, the hand let go,
    // before the shot) is drawn too; not a dead one's (its body lies a second with the crossbow still loaded).
    if ((typeof flags !== "number" || (flags & 1) === 0) && !(loadedDraws(bot, e) && !isDead(bot, e))) continue;
    const distance = e.position.distanceTo(bot.entity.position);
    if (distance > DRAW_RANGE || distance >= bestDistance) continue;
    if (!seen(e)) continue;
    // 20c4 (shotSight.ts shotSightKnobs.draws): in the vanilla profile a draw only from a shooter in the view (or there within 3 s).
    if (!drawSeen(bot, e)) continue;
    best = e;
    bestDistance = distance;
  }
  return best;
}

/**
 * What the shield is raised against now: a projectile coming at the bot, else a bow drawn at it, else
 * (`bursts`) a blaze's burst due (5x). A fight with a mob at hand passes `bursts` false: raised and
 * turned to another blaze's burst, it neither struck the blaze at hand nor blocked its punches (5x's
 * medium level: 14 blaze punches in a life, 9 of them "up", the shield towards the others).
 */
export function shotComing(bot: Bot, bursts = true, known?: (e: Entity) => boolean): Entity | null {
  // 12m (mobKnown.ts): `known`, the reflexes' triggers: a bow drawn or a burst due only from a mob the bot knows of; a
  // projectile in flight as before (its shooter was heard as it shot, with the open line it shot along).
  const seen = known ? (e: Entity): boolean => entityInSight(bot, e, undefined, DRAW_RANGE + 2) && known(e) : undefined;
  // 16q (docs/phases/16q.md, ghastShield.ts, the owner's word): never against a ghast's fireball.
  // 20c3 (farBlaze.ts perceivedShotKnobs.vanilla, the owner's word): in the vanilla profile a blaze's shot heard out of the view
  // (shotHeard: its blaze, until its fireball is seen), with the bursts (a warning before the shot is seen, as a burst due).
  // 20c4 (shotSight.ts shotSightKnobs.arrows): a bow's, a crossbow's or a drowned's shot heard the same (its shooter, until its
  // arrow is seen); the later of the two.
  return incomingProjectile(bot, shieldAgainst) ?? drawingAt(bot, seen) ?? (bursts ? latestHeardShooter(bot) : null) ?? (bursts && shieldKnobs.burst ? burstDue(bot, Date.now(), known) : null);
}

/**
 * 20c4 (shotSight.ts shotSightKnobs.coverWalk): whether the guard's threat now is an arrow's shot heard only: no projectile seen
 * coming, no bow drawn in the view (shotComing's first two), an arrow's, a crossbow's or a trident's shot heard and answered.
 */
export function arrowHeardOnly(bot: Bot, known?: (e: Entity) => boolean): boolean {
  const seen = known ? (e: Entity): boolean => entityInSight(bot, e, undefined, DRAW_RANGE + 2) && known(e) : undefined;
  if (incomingProjectile(bot, shieldAgainst) || drawingAt(bot, seen)) return false;
  return arrowShotHeard(bot) !== null;
}

/** 20c3 and 20c4: the shooter of the latest shot heard and still answered (a blaze's, farBlaze.ts; an arrow's, shotSight.ts), or null. */
function latestHeardShooter(bot: Bot): Entity | null {
  const blaze = shotHeard(bot);
  const arrow = arrowShotHeard(bot);
  if (blaze && arrow) return arrow.t >= blaze.t ? arrow.shooter : blaze.blaze;
  return blaze?.blaze ?? arrow?.shooter ?? null;
}

/** 20c3 and 20c4: the shot heard (its sound's place, when) that `threat` answers when it is a shooter heard, else null. */
export function heardShotFrom(bot: Bot, threat: Entity): { t: number; point: import("vec3").Vec3 } | null {
  if (isProjectile(threat)) return null;
  return shotHeardFrom(bot, threat.id) ?? arrowShotHeardFrom(bot, threat.id);
}

/**
 * 20c4 (shotSight.ts shotSightKnobs.raiseAtSound, .raiseAtBlazeSound; docs/phases/20c4.md section 5): whether `threat`, a shooter
 * whose shot is heard and answered, is turned to only (arm B: the shield up once its projectile is seen and would hit), not met
 * with the shield raised at the sound (arm A). A blaze's shot by `raiseAtBlazeSound` (off: arm B), an arrow's, a crossbow's or a
 * trident's by `raiseAtSound` (on: arm A). False for anything else (a projectile, a draw, a burst).
 */
export function heardTurnOnly(bot: Bot, threat: Entity): boolean {
  if (isProjectile(threat)) return false;
  if (shotHeardFrom(bot, threat.id)) return !shotSightKnobs.raiseAtBlazeSound;
  if (arrowShotHeardFrom(bot, threat.id)) return !shotSightKnobs.raiseAtSound;
  return false;
}

/**
 * 20c3: the look at what the shield is raised against: a blaze's shot heard (farBlaze.ts shotHeard) by a player's turn toward its
 * sound (turnToShotHeard: eased, aim.ts, not snapped); else as before, at once: a projectile, a blaze's eyes, a bow drawn.
 * 20c4: an arrow's shot heard (shotSight.ts arrowShotHeard) the same.
 */
export function faceShot(bot: Bot, threat: Entity): Promise<unknown> {
  const heard = heardShotFrom(bot, threat);
  if (heard) return turnToShotHeard(bot, heard);
  return bot.lookAt(isProjectile(threat) ? threat.position : threat.position.offset(0, (threat.height ?? 1.8) * 0.85, 0), true);
}

/** 5x: the burst's timing on (a switch for measuring it against the guard before). */
export const shieldKnobs = { burst: true };

/**
 * A projectile in flight within SHOT_RANGE that will pass within 1.5 of the bot's body, the nearest: the trigger to raise the
 * shield. 11y: a small fireball within RIM_SHOT_RANGE while the rim watch holds. 20c (farBlaze.ts `shots`): within
 * FAR_SHOT_RANGE while the bot does not walk too (z20f-s7: a blaze 23 off, its fireball seen first 7.1 off, the shield not up at
 * the hit). 20c2 (farBlaze.ts `hitsOnly`, the owner's word): beside a walk a small fireball within FAR_SHOT_RANGE too, but beyond
 * SHOT_RANGE only one whose way meets the walking body (walkHitTicks) within the lead of its hit; one that misses is not raised
 * for. Within SHOT_RANGE as before (or a hit within the lead). 20c3 (farBlaze.ts perceivedShotKnobs.vanilla): in the vanilla
 * profile a small fireball only once seen (fireballPerceived); arrows and the rest as before.
 */
export function incomingProjectile(bot: Bot, kinds: (name: string) => boolean = () => true): Entity | null {
  const body = bot.entity.position.offset(0, 1, 0);
  const rim = rimWatched(bot);
  // Read at the first small fireball only (the stand's reading is the bot's keys and the pathfinder's).
  let smallRange: number | undefined;
  // 20c2: the walking body (null: the guard's reading as before), read at the first small fireball only.
  let walker: Walker | null | undefined;
  const now = Date.now();
  let best: Entity | null = null;
  let bestDistance = Infinity;
  for (const e of Object.values(bot.entities)) {
    if (!e.name || !PROJECTILES.has(e.name) || !e.position || !kinds(e.name)) continue;
    const toBot = body.minus(e.position);
    const distance = toBot.norm();
    const small = e.name === "small_fireball";
    if (small && walker === undefined) walker = walkerOf(bot, rim);
    const range = small ? (walker ? FAR_SHOT_RANGE : (smallRange ??= smallFireballRange(rim, standsForShots(bot), SHOT_RANGE))) : SHOT_RANGE;
    if (distance > range || distance < 0.3) continue;
    // 20c3 (farBlaze.ts perceivedShotKnobs.vanilla): in the vanilla profile a small fireball only once seen (its shot heard is
    // shotComing's); in the open profile as before.
    if (small && !fireballPerceived(bot, e, now)) continue;
    // 20c4 (shotSight.ts shotSightKnobs.arrows, .ghasts): an arrow, a trident, a ghast's fireball the same (their shots heard are
    // shotComing's and the reflexes' turn).
    if (!small && !projectilePerceived(bot, e, now)) continue;
    const v = velocityOf(bot, e);
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed < 0.05) continue; // stuck in a block, or lying
    const along = (toBot.x * v.x + toBot.y * v.y + toBot.z * v.z) / speed;
    if (along <= 0) continue; // flying away
    const miss = Math.sqrt(Math.max(0, distance * distance - along * along));
    if (small && walker) {
      // 20c2: the far look beside a walk (the owner's question was the far look's): beyond SHOT_RANGE a fireball whose way meets
      // the walking body within the lead of its hit only; within it the line's test as before (19e2's FOOD OUT walk past the
      // blazes at hand was measured on it), or a hit within the lead.
      if (((distance <= SHOT_RANGE && miss <= 1.5) || raiseForWalkHit(walkHitTicks(walkShotOf(bot, e, v, now), walker))) && distance < bestDistance) {
        best = e;
        bestDistance = distance;
      }
      continue;
    }
    if (miss <= 1.5 && distance < bestDistance) {
      best = e;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * 20c (farBlaze.ts `known`): every small fireball within FAR_SHOT_RANGE coming at the bot (its course within 1.5 of the body, as
 * incomingProjectile reads it) notes its blaze as one that shoots at the bot (mobKnown.ts "shot"), whether the bot walks or not.
 * The reflexes' tick and each projectile's move call it. 20c3: in the vanilla profile only a fireball seen (fireballPerceived).
 */
export function noteBlazeShots(bot: Bot, now = Date.now()): void {
  if (!bot.entity) return;
  const body = bot.entity.position.offset(0, 1, 0);
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "small_fireball" || !e.position) continue;
    const toBot = body.minus(e.position);
    if (toBot.norm() > FAR_SHOT_RANGE) continue;
    // 20c3: in the vanilla profile only a fireball seen (farBlaze.ts fireballPerceived).
    if (!fireballPerceived(bot, e, now)) continue;
    if (comesAt(toBot, velocityOf(bot, e))) noteShotAt(bot, e, now);
  }
}

/**
 * 7s, the owner's shield rule for one mob that strikes at hand (the shield up until its blow, then the sword), the
 * zombie kind too: in z1w-s1 and z1o-open-s7 every zombie's blow landed with the shield down (5 in defend and 22 in
 * defend, answer_hit and a program's mc.attack), the fights going by the "plain" kind's plain attack. Their kind stays
 * "plain" for everything else (the group read: two zombies by day are no group, caution.ts). Not a drowned (run from).
 */
export const SHIELDED_PLAIN: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager"]);

/** A plain mob the shield rule fights as one that strikes (7s): the zombie kind. */
export function shieldedPlain(entity: { name?: string; heldItem?: { name?: string } | null; equipment?: Array<{ name?: string } | null | undefined> }): boolean {
  return SHIELDED_PLAIN.has(entity.name ?? "") && shieldKind(entity) === "plain";
}

/**
 * A shield fight for this mob: a shield carried, the mob's kind melee or projectile (or the zombie kind, 7s), within
 * 4.5; a shooter only while the sword reaches it (vanilla's reach, eyes to its box): a blaze hovering 3
 * off and 2 up is out of it, and the fight gave it up after 1.5 s with 0 hits, the defend and
 * fight_close reflexes started it again at once, dozens of times in a minute, while the blaze shot
 * (5j, n2 on the final tree: three deaths so, from health 20 to 0). A melee mob comes to the sword.
 */
export function shieldFightFor(bot: Bot, entity: Entity, reaches: (bot: Bot, entity: Entity) => boolean = (b, e) => entityInReach(b, e).ok): boolean {
  const kind = shieldKind(entity as never);
  const melee = kind === "melee" || shieldedPlain(entity as never);
  if (!carriesShield(bot) || (!melee && kind !== "projectile") || !entity.position || entity.position.distanceTo(bot.entity.position) > 4.5) return false;
  return melee || reaches(bot, entity);
}

/**
 * The fight by the rule above, for a mob in reach: melee kinds by fightMeleeWithShield; projectile
 * kinds with the shield up while a projectile comes at the bot and the sword between. Returns
 * whether it died; stops when it leaves reach for 1.5 s (the caller shoots it then).
 */
export async function fightWithShield(ctx: ActionContext, mobId: number, weapon: string | null, timeoutMs = 15000, options: MeleeShieldOptions = {}): Promise<{ killed: boolean; text: string; aside?: number }> {
  // 21d (vineFight.ts, vineFightKnobs.leave, the owner's word after z21b): an enderman at hand (fight_close) fought from out of
  // the climb plants (leaveTheVines first), and no climb hold through the fight (markVineFight).
  if (!vineFightKnobs.leave || ctx.bot.entities[mobId]?.name !== "enderman") return fightWithShieldHere(ctx, mobId, weapon, timeoutMs, options);
  const unmark = markVineFight(ctx.bot);
  try {
    const left = await leaveTheVines(ctx, climbPlants(), mobId);
    const fought = await fightWithShieldHere(ctx, mobId, weapon, timeoutMs, options);
    return left ? { ...fought, text: `${left}; ${fought.text}` } : fought;
  } finally {
    unmark();
  }
}

async function fightWithShieldHere(ctx: ActionContext, mobId: number, weapon: string | null, timeoutMs: number, options: MeleeShieldOptions): Promise<{ killed: boolean; text: string; aside?: number }> {
  const { bot } = ctx;
  const mob = bot.entities[mobId];
  if (!mob) return { killed: false, text: "it is gone" };
  const kind = shieldKind(mob as never);
  if (kind === "melee" || shieldedPlain(mob as never)) return fightMeleeWithShield(ctx, mobId, weapon, timeoutMs, shieldedPlain, options);
  await readyShield(bot);
  if (weapon) {
    const item = bot.inventory.items().find((i) => i.name === weapon);
    if (item && bot.heldItem?.name !== weapon) await bot.equip(item, "hand");
  }
  const start = Date.now();
  let raised = false;
  let lastSwing = 0;
  let hits = 0;
  let blocks = 0;
  let outOfReachSince = 0;
  try {
    while (Date.now() - start < timeoutMs) {
      const target = bot.entities[mobId];
      if (deathOf(bot, mobId) || (target && isDead(bot, target))) return { killed: true, text: `killed ${mob.name} with ${hits} hits, the shield up ${blocks} times` };
      if (!target || target.isValid === false) return { killed: false, text: `the ${mob.name} is gone after ${hits} hits` };
      const reach = entityInReach(bot, target);
      if (reach.ok) outOfReachSince = 0;
      else outOfReachSince ||= Date.now();
      if (target.position.distanceTo(bot.entity.position) > 6 || (outOfReachSince && Date.now() - outOfReachSince > 1500)) return { killed: false, text: `the ${mob.name} went out of reach after ${hits} hits` };
      // 5x: the shield faces the shot that comes, not the mob fought (in 5x's first medium run 7 fireballs
      // hit "up" in defend: another blaze's, the shield turned to the one in reach).
      const shot = shieldInOffHand(bot) ? shotComing(bot, false) : null;
      await bot.lookAt(shot ? (isProjectile(shot) ? shot.position : shot.position.offset(0, (shot.height ?? 1.8) * 0.85, 0)) : reach.ok ? reach.point : target.position.offset(0, (target.height ?? 1.8) / 2, 0), true);
      if (shot) {
        if (!raised) {
          bot.activateItem(true);
          raised = true;
          blocks += 1;
        }
      } else {
        if (raised) {
          bot.deactivateItem();
          raised = false;
        }
        const asked = Date.now();
        // xh2 (fightLook.ts hitAllowed): the hit only with the look the server has on the box, settled.
        if (reach.ok && Date.now() - lastSwing >= 650 && hitAllowed(bot, target) && strike(bot, target)) {
          lastSwing = Date.now();
          // 28a2 (neutralSwing.ts blowLanded): a blow that went to the one in front is no hit on this one.
          if (blowLanded(bot, target.id, asked)) hits += 1;
        }
      }
      await sleep(ctx, 50);
    }
    return { killed: false, text: `the ${mob.name} still alive after ${hits} hits` };
  } finally {
    letGoOfJump(bot);
    if (raised) bot.deactivateItem();
  }
}

/**
 * Round shield2 (docs/phases/shield2.md), the owner's word of 2026-12-05: whether the raised shield blocks a skeleton's arrows
 * at all. It does, measured on the server (arrowShield2.itest.ts: held up and facing the skeleton 8 off, every arrow that came
 * at the bot blocked, the shield's block sound and its wear, no hurt). 8v6's "no block in 79 reps" was its counter: mineflayer's
 * soundEffectHeard names the 1.21.11 registry's sounds one off, so its "item.shield.block" never came (hearing.ts soundName
 * reads them right). The game's rule (1.21.11, a living entity's blocking with the shield's blocks_attacks): the use run 5 ticks
 * (block_delay_seconds 0.25), the hit's source within 90 degrees of the head's yaw, read across only from the feet to where the
 * arrow is as it strikes (an arrow steep from a ledge right above enters the top of the box and reads as from behind half the
 * time: 8v4's drill's skeleton 5 up and 5.8 across, 4 of 20 arrows through a shield held up facing it); a use released and
 * begun again starts its 5 ticks afresh, even where the server's flags never show it down (the release and the use in one tick).
 *
 * `on`: the shield kept up where the line lowered it and raised it again at once. A shield the guard (guardStep) holds up as
 * fight_shooters is chosen stays up (reflexes.ts shieldBeside leaves it, guardAtReaction "keep"; the guard's still, lowered by
 * whatever ends the guard should the fight not begin), and the fight takes it as its own as it begins (shooterFight.ts
 * fightShooters, takeGuardShield): not lowered for the fight's block phase to raise it again 20 ms later (arrowShield2.itest.ts
 * walk, the line: the guard's shield up 420 ms for a skeleton's draw beside the walk, lowered and raised again as the fight
 * began, its 5 ticks again). Off: the line 01b60278.
 */
export const shieldHoldKnobs = { on: true };

/** shield2: the reactions that keep the shield up themselves from their start (shooterFight.ts fightShooters' block phase). */
const KEEP_GUARD_SHIELD: ReadonlySet<string> = new Set(["fight_shooters"]);

/**
 * shield2 (shieldHoldKnobs): what becomes of the guard's shield as `reaction` holds the bot (reflexes.ts shieldBeside, for the
 * reactions that keep no guard beside them): "keep" (left up, the guard's until the reaction takes it, takeGuardShield) or
 * "end" (lowered, the line). Pure.
 */
export function guardAtReaction(reaction: string, on = shieldHoldKnobs.on): "keep" | "end" {
  return on && KEEP_GUARD_SHIELD.has(reaction) ? "keep" : "end";
}

/** shield2 (shieldHoldKnobs): a fight that keeps its own shield takes the guard's as it begins, up as it is (forgetGuard). */
export function takeGuardShield(bot: Bot, on = shieldHoldKnobs.on): void {
  if (on) forgetGuard(bot);
}
