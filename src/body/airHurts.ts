// 7i: the drowning hurts the body felt, for the air reflex's watchdog. In z1p-s2 (64.2 min, full nether gear)
// ten drowning hurts of 2 came in 1.5 s steps with no reaction at all: the body read the eyes out of the
// water (in the ice over the head) while the server drowned it. The air reflex starts from what the body
// reads of the eyes and the air; this is what the server says hurt it. Two drowning hurts close together with
// no air reaction under way are a misreading, and the air reflex takes over all the same.
import type { Bot } from "mineflayer";

/**
 * The 1.21.11 server's damage type ids used here, as src/eval/hits.ts DAMAGE_TYPES has them (its registry's
 * entries in alphabetical order; airHurts.test.ts checks they agree).
 */
export const DROWN_TYPE_ID = 6;
export const IN_WALL_TYPE_ID = 22;

export type AirHurtKind = "drown" | "in_wall";

export interface AirHurt {
  t: number;
  kind: AirHurtKind;
}

/** How many such hurts, within how long, make the watchdog take over. */
export const UNANSWERED_AIR_HURTS = 2;
export const AIR_HURT_WINDOW_MS = 3000;
/** Kept this long. */
const KEPT_MS = 10000;

const hurtsOf = new WeakMap<Bot, AirHurt[]>();

/** The bot's own drowning and in-wall hurts from the server's damage_event, from now on (once per bot). */
export function watchAirHurts(bot: Bot): void {
  const marked = bot as Bot & { __airHurts?: boolean };
  if (marked.__airHurts) return;
  marked.__airHurts = true;
  hurtsOf.set(bot, []);
  bot._client.on("damage_event", (packet: { entityId: number; sourceTypeId: number }) => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    const kind: AirHurtKind | null = packet.sourceTypeId === DROWN_TYPE_ID ? "drown" : packet.sourceTypeId === IN_WALL_TYPE_ID ? "in_wall" : null;
    if (!kind) return;
    const now = Date.now();
    const list = (hurtsOf.get(bot) ?? []).filter((h) => now - h.t <= KEPT_MS);
    list.push({ t: now, kind });
    hurtsOf.set(bot, list);
  });
  bot.on("death", () => {
    hurtsOf.set(bot, []);
  });
}

/** The bot's recent drowning and in-wall hurts (empty when not watched). */
export function airHurtsOf(bot: Bot): AirHurt[] {
  return (hurtsOf.get(bot) ?? []).slice();
}

/**
 * The watchdog's look: `UNANSWERED_AIR_HURTS` hurts of one kind within `AIR_HURT_WINDOW_MS` up to `now`, all
 * after `since` (the start of the last reaction that answers them: the air reflex for drowning, free_head for a
 * wall), and no such reaction under way (`answering`). Which kind and how many, else null. Pure.
 */
export function unansweredAirHurts(hurts: AirHurt[], now: number, since: { drown: number; in_wall: number }, answering: { drown: boolean; in_wall: boolean }): { kind: AirHurtKind; count: number } | null {
  for (const kind of ["drown", "in_wall"] as const) {
    if (answering[kind]) continue;
    const count = hurts.filter((h) => h.kind === kind && now - h.t <= AIR_HURT_WINDOW_MS && h.t > since[kind]).length;
    if (count >= UNANSWERED_AIR_HURTS) return { kind, count };
  }
  return null;
}
