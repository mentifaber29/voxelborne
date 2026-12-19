// Round lavaedge1 (docs/phases/lavaedge1.md), tobycm1 run 40 (the Nether, 130.3 min): the body stood still with its box
// 0.0004 inside a lavafall's cell, which its reading of "in lava" (the box shrunk by 0.001, lavaFlow.ts before the round)
// did not count. The server burned it: its first hurt was the lava's, the eight after it fire's (a lava hurt inside the
// hurt's cooldown that a fire hurt began is dealt without an event of its own), 20 to 0 in 4.4 s, and no reaction answered
// any of them until eat_burning at health 0. The round makes the reading the server's (lavaFlow.lavaTouchCell); this is
// the net under it, as 7i's watch of the air's hurts (airHurts.ts) is under the air reflex: what the server says hurt the
// body is the lava's, whatever the body reads. A lava hurt that no lava reaction answers (none under way, none begun since)
// makes the reflexes take the way out of the lava all the same (escape_lava, its ways from the feet), at once: one lava hurt
// is 4 bare and sets the body on fire. lavaEdgeKnobs.hurt off: no watch (the line).
//
// The owner's limit (2026-12-13, passed on with the round): what the body does while it burns stays as it is: burning in the
// blaze cage, burning in its walls (break_off, the bunker after the lava), the fire after the lava, a blaze's fireball. So
// the watch is for a body that stands at lava and is not answered, nothing else:
// - only a hurt the server types `lava` (a body in a lava cell this tick); never a fire's hurt
//   (`on_fire`, `in_fire`), a fireball's, a magma block's (`hot_floor`);
// - only while the body still stands at a lava cell: its box within LAVA_NEAR of one by the server's rule (standsAtLava),
//   whatever the body's own reading says; a body that left the lava and burns has the fire's reactions as before;
// - a hurt that came within LAVA_HURT_SLACK_MS after an escape_lava was under way is that escape's (the server's last tick of
//   it in the lava, told after the body's reading said out).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { lavaTopsOf, lavaTouchCell, type Lookup } from "./lavaFlow";

/** The 1.21.11 server's damage type id of lava (src/eval/hits.ts DAMAGE_TYPES; lavaHurts.test.ts checks they agree). */
export const LAVA_TYPE_ID = 24;
/** A lava hurt this old or older is no longer answered (the body moved on, or a reaction had it). */
export const LAVA_HURT_WINDOW_MS = 2000;
/** Kept this long. */
const KEPT_MS = 10000;
/** A lava hurt told this soon after an escape_lava was last under way is still that escape's (the server's last tick in it). */
export const LAVA_HURT_SLACK_MS = 500;
/**
 * The body stands at lava when its box widened by this to every side touches a lava cell by the server's rule: more than the
 * float sums and the client's position against the server's, less than a tick's walk (a body that walked on is not at it).
 */
export const LAVA_NEAR = 0.05;

export interface LavaHurt {
  t: number;
  /** Where the body was when the hurt came (its feet). */
  at: { x: number; y: number; z: number };
}

const hurtsOf = new WeakMap<Bot, LavaHurt[]>();

/** The bot's own lava hurts from the server's damage_event, from now on (once per bot). */
export function watchLavaHurts(bot: Bot): void {
  const marked = bot as Bot & { __lavaHurts?: boolean };
  if (marked.__lavaHurts || !bot._client || typeof bot._client.on !== "function") return;
  marked.__lavaHurts = true;
  hurtsOf.set(bot, []);
  bot._client.on("damage_event", (packet: { entityId: number; sourceTypeId: number }) => {
    if (!bot.entity?.position || packet.entityId !== bot.entity.id || packet.sourceTypeId !== LAVA_TYPE_ID) return;
    const now = Date.now();
    const p = bot.entity.position;
    const list = (hurtsOf.get(bot) ?? []).filter((h) => now - h.t <= KEPT_MS);
    list.push({ t: now, at: { x: p.x, y: p.y, z: p.z } });
    hurtsOf.set(bot, list);
  });
  if (typeof bot.on === "function") {
    bot.on("death", () => {
      hurtsOf.set(bot, []);
    });
  }
}

/** The bot's recent lava hurts (empty when not watched). */
export function lavaHurtsOf(bot: Bot): LavaHurt[] {
  return (hurtsOf.get(bot) ?? []).slice();
}

/**
 * The watch's look (pure): the latest lava hurt within LAVA_HURT_WINDOW_MS up to `now`, later than LAVA_HURT_SLACK_MS after
 * `since` (when an escape_lava was last under way), with none under way (`answering`); or null.
 */
export function unansweredLavaHurt(hurts: ReadonlyArray<LavaHurt>, now: number, since: number, answering: boolean): LavaHurt | null {
  if (answering) return null;
  let last: LavaHurt | null = null;
  for (const h of hurts) if (now - h.t <= LAVA_HURT_WINDOW_MS && h.t > since + LAVA_HURT_SLACK_MS && (!last || h.t > last.t)) last = h;
  return last;
}

/** Whether a body standing at `pos` (a player's box) is at a lava cell: within LAVA_NEAR of one by the server's rule. */
export function standsAtLava(lookup: Lookup, pos: Vec3): boolean {
  return lavaTouchCell(lavaTopsOf(lookup, true), pos, { grow: LAVA_NEAR, server: true }) !== null;
}

/** The bot's body at a lava cell now (standsAtLava in its world). */
export function botAtLava(bot: Bot): boolean {
  if (!bot.entity?.position) return false;
  return standsAtLava((p) => bot.blockAt(p), new Vec3(bot.entity.position.x, bot.entity.position.y, bot.entity.position.z));
}
