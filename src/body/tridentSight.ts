// Round 14n, the death of z14a-s1 (2026-11-30, the line d64ef2a1, server 1, 37.1 min, "EvalBot was impaled by Drowned" at
// (-6073, 68, 9459); docs/phases/14n.md). At night at the surface in full iron with a shield and an iron sword, a drowned
// with a trident had followed the bot from the sea onto the land (its first trident from 22.8 off, 117 s before the death).
// At health 10 with zombies at hand the low-health flight (reflexes.ts flee) ran 26 blocks, its first leg toward the
// drowned (a trident, 9.9 to 7.4), and ended on "no hostile within 14 blocks any more" with the drowned about 14 off and
// seeing the bot. The rest after it (reflexes.ts recover) stood and ate there for 5 s: two tridents, 7.4 to 2.4, the shield
// down; a zombie that had followed came within 5, the rest ended at 3, and its two blows killed the bot 2 s later. A drowned
// throws whenever its throw's timer runs out while it sees its target (the game's ranged goal: within its 10 it only stops
// walking), once in 2 s, 2.5 through full iron on easy; the run's tridents struck from 9.4, 11.3 and 22.8 off. The run's
// model had asked for the way below already: its mc.stripMine ("I am mining below ground ... while the surface is
// dangerous at night") waited 8 s for the rest and began at health 3.
//
// So (`below`), as a witch in sight at night at the surface is answered (8i, reflexes.ts: below out of its sight down a
// shaft, nightBelow.ts goBelow) and by the owner's night rule (6p: the work goes on below): the rest after a flight, at night
// at the surface, with a pickaxe carried and no hostile at hand, while a drowned with a trident in its hand sees the bot (a
// clear line from its eyes to the bot's) within TRIDENT_SIGHT, is no rest there but the way below out of its sight (a shaft 3
// down, a block over the head; the flight first when one that follows is near, goBelow's own rule). Not on a climb's top.
// Off, or any of those not so: the rest as before. Nothing else changes: the flights (their legs, their end), the drowned
// rules of 6d and 6i (waterThreats.ts: on land the flight from one only after its hit), the group's flight, the guard.
// Measured on a built field (tridentFlight14n.itest.ts): the line 13 of 23 dead, this 3 of 23, each of the 3 a way below
// that did not get down (docs/phases/14n.md).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { nightAtSurface } from "./caution";
import { AT_HAND } from "./nightBelow";
import { nearbyEntities, type EntityInfo } from "./observe";
import { drownedNight, inWater, throwsTridents } from "./waterThreats";

/** 14n: a drowned's trident is weighed this far (the run's from 22.8; the drowned the rules read, waterThreats.ts drownedAbout, within 24). */
export const TRIDENT_SIGHT = 24;

/** 14n: the switch (the server test's line with it off). */
export const tridentSightKnobs: { below: boolean } = { below: true };

/** The server test's arm: the fix (true) or the line (false). */
export function setTridentArm(fix: boolean): void {
  tridentSightKnobs.below = fix;
}

/** 14n: after a way below from a rest that did not get there (no ground, a hole that would not seal), not again before this. */
export const BELOW_AGAIN_MS = 30_000;

/**
 * 14n: whether a drowned throws its trident at the bot from where it is (pure): one with a trident in its hand (`trident`)
 * whose eyes see the bot's (`seesBot`), within TRIDENT_SIGHT, while it goes after the bot (`after`: at night, or the bot in
 * the water: by day a drowned goes after a player in the water only, the game's rule for its target).
 */
export function tridentAtBot(d: { name: string; distance: number; trident: boolean; seesBot: boolean }, after: boolean): boolean {
  return after && d.name === "drowned" && d.trident && d.seesBot && d.distance <= TRIDENT_SIGHT;
}

/** 14n: whether the eyes of `e` see the bot's (a ray between them through no block). */
function seesBot(bot: Bot, e: Entity): boolean {
  const from = e.position.offset(0, ((e.height as number | undefined) ?? 1.95) * 0.85, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  return d < 0.5 || !bot.world?.raycast?.(from, to.minus(from).normalize(), d);
}

/** 14n: tridentAtBot for a hostile as the client sees it. */
export function throwsAtBot(bot: Bot, e: EntityInfo): boolean {
  if (e.name !== "drowned" || e.distance > TRIDENT_SIGHT || !bot.entity) return false;
  const entity = bot.entities[e.id];
  if (!entity?.position) return false;
  return tridentAtBot({ name: e.name, distance: e.distance, trident: throwsTridents(entity), seesBot: seesBot(bot, entity) }, drownedNight(bot) || inWater(bot));
}

/** 14n: the nearest of `hostiles` that throws at the bot now (the knob on), or undefined. */
export function tridentThrower(bot: Bot, hostiles: ReadonlyArray<EntityInfo>): EntityInfo | undefined {
  if (!tridentSightKnobs.below) return undefined;
  return hostiles.find((e) => throwsAtBot(bot, e));
}

/**
 * 14n (pure): whether the rest a thrower sees goes below instead: the knob on, at night at the surface (caution.ts
 * nightAtSurface), a pickaxe carried, no hostile within nightBelow.ts AT_HAND (one at hand is fought or fled first), not
 * within BELOW_AGAIN_MS of a way below from a rest that did not get there.
 */
export function tridentBelow(s: { night: boolean; pickaxe: boolean; atHand: number; now: number; quietUntil: number }): boolean {
  return tridentSightKnobs.below && s.night && s.pickaxe && s.atHand === 0 && s.now >= s.quietUntil;
}

const belowQuiet = new WeakMap<Bot, number>();

/** 14n: until when no way below follows a rest (noteTridentBelow), 0 for none. */
export function tridentBelowQuietUntil(bot: Bot): number {
  return belowQuiet.get(bot) ?? 0;
}

/** 14n: tridentBelow from the client's view now. */
export function tridentBelowNow(bot: Bot, now = Date.now()): boolean {
  return tridentBelow({
    night: nightAtSurface(bot),
    pickaxe: bot.inventory.items().some((i) => i.name.endsWith("_pickaxe")),
    atHand: nearbyEntities(bot, { kind: "hostile", maxDistance: AT_HAND }).length,
    now,
    quietUntil: tridentBelowQuietUntil(bot)
  });
}

const belowUnderWay = new WeakSet<Bot>();

/** 14n: the way below from a rest under way: as 7q's go_below, not cut for the next program (reflexes.ts holdingWalls). */
export function tridentBelowUnderWay(bot: Bot): boolean {
  return belowUnderWay.has(bot);
}

/** 14n: `go` (the way below from a rest) with tridentBelowUnderWay true meanwhile. */
export async function belowFromRest<T>(bot: Bot, go: () => Promise<T>): Promise<T> {
  belowUnderWay.add(bot);
  try {
    return await go();
  } finally {
    belowUnderWay.delete(bot);
  }
}

/** 14n: a way below from a rest that did not get there (goBelow's words): not again for BELOW_AGAIN_MS. */
export function noteTridentBelow(bot: Bot, words: string, now = Date.now()): void {
  if (!/ over the head: out of their reach/.test(words)) belowQuiet.set(bot, now + BELOW_AGAIN_MS);
}
