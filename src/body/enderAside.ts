// Round settle1 (docs/phases/settle1.md; cm4gc-02, the line a555372c, 108.8 min, "slain by Enderman" in a warped forest of the
// Nether at (10, 70, 163), during mc.pearlHunt). Two angry endermen at the bot on the crown of a huge warped fungus, the bot in a
// golden helmet, iron armour, an iron sword and a shield. Both enderman fights fight one fixed enderman, and their sword's window
// opens only after that one's own swing (endermanFight.ts fightEnderman: SWING_WINDOW_MS after it, or QUIET_STRIKE_MS in reach
// with no swing of it; shield.ts fightMeleeWithShield, fight_close's fight for an enderman: 700 ms after it, or QUIET_SWING_MS).
// The defend fought #19171 11.4 s and struck 4 blows; from -21.5 s to -14.6 s before the death it struck none and took no hurt:
// #19171 stood out of the sword's reach, #19241 at the bot, and #19241's swings, into the shield, opened no window. Then three
// fight_close reactions, each fixed on one of them, each "it went out of reach after 1 hits" while the other struck from beside
// the shield (#19241 from 1.0 off at -3.52 s, the fight on #19171). The round's drill (settle1.itest.ts) showed both: on the crown
// two early reps of the line died with fight_close fixed on one 2 to 5 off while the other struck from 0.03 to 1.6 every second,
// five and six blows in a row unanswered; its "apart" case (the one fought set out of reach, the other let go at hand) gave the
// defend's gap in every rep of the line (B's blows 4 to 7, 2 to 15.8 s without a swing) and none with this rule.
//
// The rule (asideKnobs.on, SETTLE1_ASIDE=off: the line): while the enderman a fight is on is out of the sword's reach, another
// enderman angry at the bot that swung at hand within the fight's window and is in the sword's reach now is the one fought: its
// swing opens the window, it is struck in it, and the fight goes on with it (one at a time, by the shield rule, as before). Its
// swing, not its hurt: a blow on the raised shield sends the bot no damage_event, and in the drill fewer than half of the blows
// that hurt came with one, so chaseStriker.ts's strikerAtHand (12r's striker, damage events) does not see them. With the target
// in reach nothing changes. Known by the vanilla rule only (endermanFight.ts endermanKnown: seen, heard, or its hit).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { angryForBody } from "./gaze";
import { isDead } from "./threats";

/** settle1: the switch (SETTLE1_ASIDE=off: the line a555372c, each fight on its one enderman to the end). */
export const asideKnobs = { on: (process.env.SETTLE1_ASIDE ?? "on").trim().toLowerCase() !== "off" };

/** A swing this far from the bot is not at it (endermanFight.ts's own watch: 5). */
export const SWING_NEAR = 5;

/** One other enderman as the rule reads it. */
export interface AsideOne {
  id: number;
  /** Its last swing at hand (0: none seen). */
  swung: number;
  /** Angry at the bot (gaze.ts angryForBody). */
  angry: boolean;
  /** In the sword's reach now (vanilla.ts entityInReach). */
  inReach: boolean;
  /** Known by the profile's rule (endermanFight.ts endermanKnown). */
  known: boolean;
}

/**
 * settle1 (pure): the enderman to fight instead of the target, or null: the target out of reach, and of the others angry at the
 * bot, known and in reach, the one whose swing at hand came last within `windowMs` of `now`.
 */
export function asideSwinger(targetInReach: boolean, others: readonly AsideOne[], now: number, windowMs: number, on = asideKnobs.on): number | null {
  if (!on || targetInReach) return null;
  let best: number | null = null;
  let at = -Infinity;
  for (const o of others) {
    if (!o.angry || !o.known || !o.inReach || o.swung <= 0 || now - o.swung >= windowMs) continue;
    if (o.swung > at) {
      best = o.id;
      at = o.swung;
    }
  }
  return best;
}

const swingsOf = new WeakMap<Bot, Map<number, number>>();

/** settle1: every enderman's last swing within SWING_NEAR of the bot (install once; again is a no-op). */
export function watchEndermanSwings(bot: Bot): Map<number, number> {
  let swings = swingsOf.get(bot);
  if (swings) return swings;
  const kept = new Map<number, number>();
  swings = kept;
  swingsOf.set(bot, kept);
  bot.on("entitySwingArm", (e: Entity) => {
    if (e.name !== "enderman" || !bot.entity || !e.position || e.position.distanceTo(bot.entity.position) > SWING_NEAR) return;
    kept.set(e.id, Date.now());
    if (kept.size > 64) kept.delete(kept.keys().next().value as number);
  });
  return kept;
}

/** The last swing at hand of this enderman (watchEndermanSwings), 0 when none was seen. */
export function lastSwingOf(bot: Bot, id: number): number {
  return swingsOf.get(bot)?.get(id) ?? 0;
}

/**
 * settle1: a switch told to the trace ("enderman_aside"; eval/runner.ts), never to the model: the fight, the one now fought and
 * the one left, their distances and the last swing's age.
 */
export function noteAside(bot: Bot, fight: string, fought: number, left: number, leftEntity: Entity | undefined, at = Date.now()): void {
  const me = bot.entity?.position;
  const off = (x: Entity | undefined): string => (me && x?.position ? x.position.distanceTo(me).toFixed(1) : "?");
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("enderman_aside", `${fight}: enderman #${fought} at hand (${off(bot.entities[fought])} off, its swing ${at - lastSwingOf(bot, fought)} ms ago) fought, #${left} (${off(leftEntity ?? bot.entities[left])} off) out of the sword's reach`);
  } catch {
    // a listener's trouble is not the fight's
  }
}

/**
 * settle1: the other endermen near the bot as asideSwinger reads them (not `targetId`, not dead). `inReach` and `known` are the
 * callers' (vanilla.ts entityInReach, endermanFight.ts endermanKnown), passed in to keep this module below both.
 */
export function asideOthers(bot: Bot, targetId: number, inReach: (e: Entity) => boolean, known: (e: Entity) => boolean): AsideOne[] {
  const swings = watchEndermanSwings(bot);
  const out: AsideOne[] = [];
  if (!bot.entity) return out;
  for (const e of Object.values(bot.entities)) {
    if (e === bot.entity || e.id === targetId || e.name !== "enderman" || !e.position || e.isValid === false || isDead(bot, e)) continue;
    if (e.position.distanceTo(bot.entity.position) > SWING_NEAR) continue;
    const swung = swings.get(e.id) ?? 0;
    if (swung <= 0) continue;
    out.push({ id: e.id, swung, angry: angryForBody(bot, e), inReach: inReach(e), known: known(e) });
  }
  return out;
}
