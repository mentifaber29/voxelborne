// Round witch1 (docs/phases/witch1.md): tobycm10's run 12 (the line 8c79cd7b, 94.3 min, "Toby was killed by Witch using magic" at
// (-663, 62, -60), night, full iron, a shield, an iron sword, food 17). go_below dug from a witch 3 down; the witch came down after
// the bot into its own cell ("fought there, then the roof": words only, nothing fought it), and the witch's after-flight began in the
// shaft, whose four sides at the feet and the head were solid. It stood still twice, and its walls set a block over the head. The
// witch's first throw there was poison (the effect at 5638.1 s of the recording, 0.8 s before that flight's end; its first tick at
// 5639.1). The low-health flight came next (at 5639.6, health 17, the poison counted as lost), stood still twice too, and only the
// walls' hold struck the witch, from 5642.3 on. By then (5641.1) its weakness had hit the bot (Weakness I, 90 s): the iron sword's
// blow was 2 (the recording's witch health: 26 to 24 a blow), and the witch drank itself back up by 4 seven times. 26 swings in
// 16.8 s left it at 10.25; the poison took the bot 1 every 1.25 s from 18 to 1.1 (no healing at food 17), and a harming splash
// ended it.
//
// cell1's rule (ownCell.ts, the owner's word of 2026-12-14) fights a mob that attacks the bot in its own cell where the flight is
// not possible, at the flight's start already where walls stand round the bot (fleeOrCellFoe). "Attacks the bot" was a hit of the
// mob's own that the server named (threats.ts recentHits). A witch's potions name no one: the poison's ticks and the weakness and
// slowness it gives come with no cause (the damage_event's cause 0, the effect packet), only its harming splash names it. So the
// witch in the bot's walled cell never counted as attacking, and both flights ran where cell1 would have fought it at once: from
// 5638.2 s, 2.9 s of blows of 6 before the weakness came (a hurt witch drinks, and drinking it throws nothing).
//
// The owner's word of 2026-12-16 ("just the same as with other mobs ... that should hold for all hostile mobs, he must never
// just stand there and let himself be killed"): a harm the server names no one for counts as an attack of the hostile mob in the bot's own cell
// that deals such harm. Kept here: the bot's hurts of the effect kinds with no cause (magic: poison's ticks, a splash's; indirect
// magic with no owner; wither's ticks) and the harmful effects it gains (poison, weakness, slowness, wither), each with its time.
// ownCell.ts reads them for the kinds whose harm comes so (HARMS_UNNAMED): the witch (its splashes), and the poison and wither
// ticks after a cave spider's bite, a bogged's arrow and a wither skeleton's blow. Every other kind still needs a hit of its own
// (cell1's narrowing: a mob that never harms the bot is not fought; a zombie held in the cell is not fought for a poison).
//
// unnamedHarmKnobs.on (WITCH1=off: the line 8c79cd7b, an unnamed harm counts for no mob, and the witch's go_below ends with the
// plain flight). Measured on the run's shaft: witch1.itest.ts.
import type { Bot } from "mineflayer";

function knobsFromEnv(): { on: boolean } {
  const v = (process.env.WITCH1 ?? "").trim().toLowerCase();
  return { on: !(v === "off" || v === "line") };
}

/** witch1: an unnamed harm counts as the attack of the mob in the bot's own cell that deals such harm (off: the line 8c79cd7b). */
export const unnamedHarmKnobs = knobsFromEnv();

/**
 * The 1.21.11 server's damage type ids of the effect kinds, as src/eval/hits.ts DAMAGE_TYPES has them (its registry's entries in
 * alphabetical order; witch1.test.ts checks they agree): magic (poison's ticks, a harming splash with no thrower), indirect
 * magic (a splash or fangs whose owner is gone), wither (the effect's ticks).
 */
export const MAGIC_TYPE_ID = 27;
export const INDIRECT_MAGIC_TYPE_ID = 23;
export const WITHER_TYPE_ID = 48;
const UNNAMED_TYPES: ReadonlySet<number> = new Set([MAGIC_TYPE_ID, INDIRECT_MAGIC_TYPE_ID, WITHER_TYPE_ID]);

/** The effects a mob's potion, bite, arrow or blow gives (the registry's names): gained, they are its harm. */
export const HARMFUL_EFFECTS: ReadonlySet<string> = new Set(["Poison", "Weakness", "Slowness", "Wither"]);

/** Whether a damage_event on the bot is a harm the server names no one for (pure): an effect kind's damage, no cause. */
export function unnamedHurt(p: { sourceTypeId: number; sourceCauseId?: number }): boolean {
  return UNNAMED_TYPES.has(p.sourceTypeId) && !p.sourceCauseId;
}

/** When each bot last took such a harm (a hurt or a harmful effect gained). */
const lastOf = new WeakMap<Bot, number>();

/** witch1: the bot's harms that name no one, from now on (once per bot; body.ts, beside threats.ts trackAttackers). */
export function watchUnnamedHarm(bot: Bot): void {
  const marked = bot as Bot & { __unnamedHarm?: boolean };
  if (marked.__unnamedHarm) return;
  marked.__unnamedHarm = true;
  const client = (bot as unknown as { _client?: { on?: (event: string, f: (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }) => void) => void } })._client;
  client?.on?.("damage_event", (p) => {
    if (bot.entity && p.entityId === bot.entity.id && unnamedHurt(p)) lastOf.set(bot, Date.now());
  });
  bot.on("entityEffect", (entity: { id?: number } | undefined, effect: { id: number }) => {
    if (!bot.entity || entity?.id !== bot.entity.id) return;
    const name = (bot.registry as { effects?: Record<number, { name?: string } | undefined> }).effects?.[effect.id]?.name;
    if (name && HARMFUL_EFFECTS.has(name)) lastOf.set(bot, Date.now());
  });
  bot.on("death", () => {
    lastOf.delete(bot);
  });
}

/** How long ago the bot's last harm that names no one was, in ms; null: none known (or the watch not started). */
export function unnamedHarmAgo(bot: Bot, now = Date.now()): number | null {
  const t = lastOf.get(bot);
  return t === undefined ? null : now - t;
}
