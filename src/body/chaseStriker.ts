// Round 12h (docs/phases/12h.md): z11h-s1 (the line b16e11d, server 1, 106 min, "EvalBot burned to death" at (-1697, 68,
// 1045) in the Nether), at a fortress's blaze spawner. The model's program `mc.attack` on the nearest blaze (#18129, 3.3 off)
// walked the bot into the spawner room's south-east corner and held it there 27 s: #18129 hovered over the room's wall 2.9
// off, charging, and the chase's guard (shield.ts guardStep: up while a shot or a blaze's burst comes, the chase's own step
// waiting meanwhile) turned the shield to it and its bursts again and again; two other blazes at hand, #18130 0.5 off and
// #18037 1.7 off, punched the bot from behind the shield five times, 20 to 11.4, and nothing struck them: the chase fights
// its target only, and the reflexes leave the hits to a program's own fight by design (reflexes.ts: no defend, no
// answer_hit while activity.fighting). No blaze died in those 27 s. Then the low-health break-off at 11, burning, dead.
//
// The rule (the owner's shield rule for one that strikes at hand, 5x's rule of the fight at hand): in the chase, a mob whose
// own blow (its punch, its bite: not its fireball or arrow) landed on the bot within STRUCK_WITHIN_MS and that is in the
// sword's reach now (vanilla's reach), the target or another, is fought first by the shield fight at hand (shield.ts
// fightWithShield: the shield up only for a shot in flight, facing it, the sword between; a melee kind by the shield rule
// until its blow), then the chase goes on. With a shield carried only: the guard that turns away is the shield's.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { isDead } from "./threats";
import { entityInReach } from "./vanilla";

/** A mob's own blow on the bot this recent makes it the chase's striker (a blaze at hand punches about once a second). */
export const STRUCK_WITHIN_MS = 3000;
/** The striker is fought at most this long at a time (the shield fight's own ends first: dead, out of reach 1.5 s, 6 off). */
export const STRIKER_FIGHT_MS = 15000;
/** Blows kept this long. */
const KEEP_MS = 10000;

export interface Blow {
  id: number;
  t: number;
}

const blowsOf = new WeakMap<Bot, Blow[]>();

/**
 * A damage_event on the bot that is a mob's own blow: its cause the direct source (not an arrow, a fireball or a potion of
 * it; reflexes.ts's own reading for the stand watch), the cause's id (the packet's ids are one up). Null otherwise. Pure.
 */
export function blowOf(packet: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }, botId: number): number | null {
  if (packet.entityId !== botId || !(Number(packet.sourceCauseId) > 0)) return null;
  const cause = Number(packet.sourceCauseId) - 1;
  if (cause === botId) return null;
  const direct = packet.sourceDirectId;
  return direct === undefined || direct === packet.sourceCauseId ? cause : null;
}

/** Notes each mob's own blow on the bot (install once; again is a no-op). */
export function watchBlows(bot: Bot): void {
  if (blowsOf.has(bot)) return;
  const list: Blow[] = [];
  blowsOf.set(bot, list);
  const client = (bot as unknown as { _client?: { on(event: string, listener: (packet: never) => void): void } })._client;
  client?.on("damage_event", (packet: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }) => {
    if (!bot.entity) return;
    const id = blowOf(packet, bot.entity.id);
    if (id === null) return;
    const now = Date.now();
    list.push({ id, t: now });
    while (list.length > 0 && now - list[0].t > KEEP_MS) list.shift();
  });
  bot.on("death", () => {
    list.length = 0;
  });
}

/** The blows noted for the bot (watchBlows), oldest first. */
export function blowsOn(bot: Bot): readonly Blow[] {
  return blowsOf.get(bot) ?? [];
}

/**
 * The mob to fight first: of those whose blow landed within STRUCK_WITHIN_MS before `now`, the one that struck last, that
 * `fightable` holds for (alive, in the sword's reach); null when none. Pure.
 */
export function strikerFirst(blows: readonly Blow[], now: number, fightable: (id: number) => boolean): number | null {
  const seen = new Set<number>();
  for (let i = blows.length - 1; i >= 0; i--) {
    const b = blows[i];
    if (now - b.t > STRUCK_WITHIN_MS) break;
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    if (fightable(b.id)) return b.id;
  }
  return null;
}

/** The mob at hand that struck the bot lately and is in the sword's reach now, alive (strikerFirst on the bot's blows), or null. */
export function strikerAtHand(bot: Bot, now = Date.now()): Entity | null {
  const id = strikerFirst(blowsOn(bot), now, (i) => {
    const e = bot.entities[i];
    return !!e && e !== bot.entity && e.isValid !== false && !isDead(bot, e) && entityInReach(bot, e).ok;
  });
  return id === null ? null : (bot.entities[id] ?? null);
}
