// Round anger1 (docs/phases/anger1.md), the death of tobyclara1 run 16 (2026-12-11, the line 94a8e02d, a cloud VM, 120 min, "Toby
// burned to death" at (538, 41, 54) in the Nether, in full iron with a golden helmet and a shield). In mc.pearlHunt the bot looked
// an enderman (19040) in the eyes 37 blocks off; it teleported away, the hunt lost it behind the rock 15 s later ("not followed
// through the rock") and walked on. 53 s after that its walk went along a ledge of netherrack over a drop of 31 onto the lava sea
// (the recording: open to the north and east, the ground's wall on the inland side): calm (5q, the owner's word: full health, no
// reaction, no hostile within 5), so no edge cost. 19040, still angry, teleported to 3 blocks off; the walk stopped with the bot
// on the ledge's outer corner (x 536.9, its box 0.2 over the drop), the hunt's fight began there (10l: a narrow place, no move,
// sneak held, the shield up) and its blow came 0.2 s in, before the shield blocks (a quarter second): the push lifted the body
// (the fall's ticks: sneak held, 0.6 up) and carried it 1.5 east, 31.6 down into the lava. Out by a pearl, burning at 9, the same
// enderman struck again; dead 9 s after the fall.
//
// The owner's word (2026-12-11, translated): "normally he should not stay at deadly edges where a blow can throw him into lava";
// after the round's look at both falls of the day, the fix for run 16 only. Two parts:
// - An enderman the bot knew angry (the game's flag while the profile knows it, or one the bot provoked) stays in mind while it
//   may still come: 19040 came back by teleport 53 s after it was lost, and again 4 s after the pearl. Kept until it is known
//   dead, seen calm, or ANGER_KEEP_MS after it was last known angry. While one is kept, the pearl hunt's walks are in the danger
//   mode (nav.ts holdWalkDanger: 5q's edge rule, a step beside a deadly drop three times its cost), so a way inland is taken
//   where there is one. Only the hunt's walks (angerWalkHold, pearlHunt.ts): the rest walks as before.
// - The hunt's own fight (endermen.ts huntEnderman, endermanFight.ts `rimStep`) steps out of the enderman's push as 16q's
//   fight_close does (edge.ts stepOutOfThePush: where its open blow carries the bot over a deadly edge, to the nearest stand within
//   the step's reach where it does not): at the fight's start and after each of its swings, back on the ground.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { endermanKnown } from "./endermanFight";
import { angryForBody } from "./gaze";
import { holdWalkDanger } from "./nav";
import { deathOf, isDead } from "./threats";

/** anger1: `walk` the hunt's walks in the danger mode while an angry enderman is kept; `step` the hunt's fight's step out of the push. ANGER1=off: neither (the line). */
export const angerKnobs = {
  walk: (process.env.ANGER1 ?? "on").trim().toLowerCase() !== "off",
  step: (process.env.ANGER1 ?? "on").trim().toLowerCase() !== "off"
};

/** An enderman last known angry this long ago is let go of (19040 came back 53 s after it was lost: three times that). */
export const ANGER_KEEP_MS = 180_000;
/** The physics ticks between two looks at the endermen (a quarter second). */
const LOOK_TICKS = 5;

/** What one look read of an enderman the bot has in its entities. */
export interface AngerSeen {
  id: number;
  /** The profile knows it now (vanilla: in sight, heard, or it just hit the bot). */
  known: boolean;
  /** The game's flag (it has a target) or provoked by the bot. */
  angry: boolean;
  dead: boolean;
}

/**
 * anger1: the endermen kept as angry (id to when last known angry) after a look: one known and angry now kept from now; one kept
 * before stays until it is dead (`deadOf` for one no longer in the entities), known calm, or older than `keepMs`. Pure.
 */
export function nextAnger(kept: ReadonlyMap<number, number>, seen: readonly AngerSeen[], deadOf: (id: number) => boolean, now: number, keepMs = ANGER_KEEP_MS): Map<number, number> {
  const next = new Map<number, number>();
  const byId = new Map(seen.map((s) => [s.id, s]));
  for (const s of seen) if (!s.dead && s.known && s.angry) next.set(s.id, now);
  for (const [id, at] of kept) {
    if (next.has(id)) continue;
    const s = byId.get(id);
    if (s?.dead || deadOf(id)) continue;
    if (s?.known && !s.angry) continue;
    if (now - at > keepMs) continue;
    next.set(id, at);
  }
  return next;
}

/** anger1: the words for the walk's danger (nav.ts walk_mode's why), or null with none kept. Pure. */
export function angerWords(kept: ReadonlyMap<number, number>, now: number): string | null {
  if (kept.size === 0) return null;
  const latest = Math.max(...kept.values());
  const who = kept.size === 1 ? "an enderman" : `${kept.size} endermen`;
  return `${who} angry at the bot ${Math.round((now - latest) / 1000)} s ago, not seen dead or calm since (it comes back by teleport)`;
}

const memories = new WeakMap<Bot, Map<number, number>>();
const deathsWatched = new WeakSet<Bot>();

/** An enderman that dies is let go of at once, also between two hunts (the reflexes' fights kill them too; deathOf keeps 30 s). */
function watchDeaths(bot: Bot): void {
  if (deathsWatched.has(bot)) return;
  deathsWatched.add(bot);
  bot.on("entityDead", (e: Entity) => {
    if (e) memories.get(bot)?.delete(e.id);
  });
}

/** anger1: one look at the endermen the bot has (a calm one never kept is passed over: no sight ray for it). */
export function noteAnger(bot: Bot, now = Date.now()): void {
  if (!bot.entity) return;
  watchDeaths(bot);
  const kept = memories.get(bot) ?? new Map<number, number>();
  const seen: AngerSeen[] = [];
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (e.name !== "enderman" || !e.position || e === bot.entity) continue;
    const angry = angryForBody(bot, e);
    if (!angry && !kept.has(e.id)) continue;
    const dead = isDead(bot, e);
    seen.push({ id: e.id, known: !dead && endermanKnown(bot, e, now), angry, dead });
  }
  memories.set(bot, nextAnger(kept, seen, (id) => !!deathOf(bot, id), now));
}

/** anger1: why the walks keep to the danger mode now (an angry enderman kept), or null. Reads, looks at nothing. */
export function angryLeft(bot: Bot, now = Date.now()): string | null {
  const kept = memories.get(bot);
  if (!kept) return null;
  const left = nextAnger(kept, [], (id) => !!deathOf(bot, id), now);
  memories.set(bot, left);
  return angerWords(left, now);
}

/** anger1, for the server test: an enderman kept as angry from `at` (as a look would keep it). */
export function keepAnger(bot: Bot, id: number, at = Date.now()): void {
  const kept = memories.get(bot) ?? new Map<number, number>();
  kept.set(id, at);
  memories.set(bot, kept);
}

/** anger1, for the server test: nothing kept. */
export function forgetAnger(bot: Bot): void {
  memories.delete(bot);
}

/**
 * anger1: for a call's time (pearlHunt.ts), the endermen looked at every quarter second and the walks in the danger mode while an
 * angry one is kept. `say` gets a line when that begins and ends (the hunt's trace lines). Returns the release.
 */
export function angerWalkHold(bot: Bot, say: (line: string) => void = () => undefined): () => void {
  if (!angerKnobs.walk) return () => undefined;
  let ticks = 0;
  const look = (): void => {
    if (ticks++ % LOOK_TICKS === 0) noteAnger(bot);
  };
  bot.on("physicsTick", look);
  let held: string | null = null;
  const release = holdWalkDanger(bot, () => {
    const why = angryLeft(bot);
    if (!!why !== !!held) say(why ? `the walks keep off deadly edges: ${why}` : `the walks calm again: no angry enderman kept`);
    held = why;
    return why;
  });
  return () => {
    release();
    bot.removeListener("physicsTick", look);
  };
}
