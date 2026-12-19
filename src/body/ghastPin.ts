// Round 12b (docs/phases/12b.md): z11e-s1 (82 min, "burned to death" in the Nether). A ghast 38 to 50 off over the lava sea
// fired every 3 s for the last 77 s; the dodges (two out_of_fire, ghast_away "out of its sight" three times, firm_ground,
// step_aside) never took the bot out of its sight for long: it found the bot again within seconds each time. From 19 s before
// the death the bot burned without a break, each new burst setting fire at its feet again, and its one meal in that time was
// a melon slice at food 19 (the smallest meal for the gap: almost no saturation, and at a full bar the healing runs on
// saturation). Health 20 to 0 in about 23 s.
//
// Here, what the body counts for that:
// - the bursts at the bot: a ghast's fireball or its blast hurting it, or a fire set at its feet within a moment of a burst
//   by it (the server's damage_event, the explosion packet, the blocks' updates);
// - the dodges from a ghast (ghastDodge.ts: the step aside, the walk out of its sight);
// - pinnedByGhast: two or more such bursts and two or more such dodges within PINNED_MS: the dodges are not getting the bot
//   out of the ghast's sight, and that is 10h's "no way out" (the owner, 2026-11-25: "yes, he may hit ghast balls back,
//   but only when there is no other way and he e.g. finds no way out"). The next fireball is hit back (ghastHitBack.ts).
// - the fire hurts (in_fire, on_fire, lava), for the meal while burning (burningMealWanted): the one that heals.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { healthLost } from "./breakOff";
import { onFire } from "./threats";

/** The 1.21.11 server's damage type ids used here (src/eval/hits.ts DAMAGE_TYPES; ghastPin12b.test.ts checks they agree). */
export const FIREBALL_TYPE_ID = 14;
export const IN_FIRE_TYPE_ID = 21;
export const LAVA_TYPE_ID = 24;
export const ON_FIRE_TYPE_ID = 31;
/** A mob's blast (a ghast's fireball bursting by the bot: the source's attacker the ghast). */
export const MOB_EXPLOSION_TYPE_ID = 35;

/** The window the bursts and dodges are counted in (the brief: "the dodges of the last ~20 s"). */
export const PINNED_MS = 20000;
export const PINNED_BURSTS = 2;
export const PINNED_DODGES = 2;
/** An explosion this near the bot's middle is taken as a burst by it (a power-1 burst sets its fires within about 1.7). */
const BURST_NEAR = 5;
/** A hurt or a fire at the feet this soon after such an explosion is that burst's. */
const BURST_MS = 700;
/** A ghast known about within this: the explosion is a ghast's. */
const GHAST_ABOUT = 100;
/** A fire hurt this recent counts as burning (the metadata's flag may come late or early). */
export const FIRE_HURT_MS = 2500;
/** The health at or under which a meal while burning is the one that heals (the eat reflex's own hurt line, EAT_WHEN_HURT_BELOW_HEALTH). */
export const BURN_MEAL_HEALTH = 14;
/** Health lost within this: falling. */
const FALLING_MS = 3000;
const KEEP_MS = 30000;

export interface GhastBurst {
  t: number;
  /** How it counted: a hit (a fireball or its blast hurt the bot), or a fire set at its feet. */
  how: "hit" | "fire";
}

interface State {
  bursts: GhastBurst[];
  dodges: number[];
  fireHurts: number[];
  /** The last explosion by the bot, and whether it counted already. */
  last: { t: number; counted: boolean } | null;
}

const states = new WeakMap<Bot, State>();

function stateOf(bot: Bot): State {
  let s = states.get(bot);
  if (!s) states.set(bot, (s = { bursts: [], dodges: [], fireHurts: [], last: null }));
  return s;
}

function prune(list: Array<{ t: number } | number>, now: number): void {
  while (list.length > 0) {
    const first = list[0];
    const t = typeof first === "number" ? first : first.t;
    if (now - t <= KEEP_MS) break;
    list.shift();
  }
}

function ghastAbout(bot: Bot): boolean {
  const me = bot.entity?.position;
  if (!me) return false;
  return Object.values(bot.entities).some((e) => e.name === "ghast" && !!e.position && e.position.distanceTo(me) <= GHAST_ABOUT);
}

/** A ghast's burst by the bot counted once: by its hurt, or by a fire at its feet, whichever comes first. */
function countBurst(s: State, how: GhastBurst["how"], now: number): void {
  if (s.last && now - s.last.t <= BURST_MS) {
    if (s.last.counted) return;
    s.last.counted = true;
  }
  s.bursts.push({ t: now, how });
  prune(s.bursts, now);
}

/** Whether the fire cell `c` is at the feet of a body standing at `p`: in or beside its cells (half a block round), the feet's level and the one under and over. */
export function fireAtFeet(p: { x: number; y: number; z: number }, c: { x: number; y: number; z: number }): boolean {
  const feet = Math.floor(p.y + 0.2);
  if (c.y < feet - 1 || c.y > feet + 1) return false;
  return c.x >= Math.floor(p.x - 0.8) && c.x <= Math.floor(p.x + 0.8) && c.z >= Math.floor(p.z - 0.8) && c.z <= Math.floor(p.z + 0.8);
}

/** The bot's ghast bursts and fire hurts from now on (once per bot; the reflexes start it). */
export function watchGhastFire(bot: Bot): void {
  const marked = bot as Bot & { __ghastPin?: boolean };
  if (marked.__ghastPin || typeof bot.on !== "function" || !bot._client) return;
  marked.__ghastPin = true;
  const s = stateOf(bot);
  bot._client.on("damage_event", (p: { entityId: number; sourceTypeId: number; sourceCauseId: number }) => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const now = Date.now();
    if (p.sourceTypeId === IN_FIRE_TYPE_ID || p.sourceTypeId === ON_FIRE_TYPE_ID || p.sourceTypeId === LAVA_TYPE_ID) {
      s.fireHurts.push(now);
      prune(s.fireHurts, now);
      return;
    }
    if (p.sourceTypeId !== FIREBALL_TYPE_ID && p.sourceTypeId !== MOB_EXPLOSION_TYPE_ID) return;
    const cause = p.sourceCauseId > 0 ? bot.entities[p.sourceCauseId - 1] : undefined;
    if (cause?.name === "ghast") countBurst(s, "hit", now);
  });
  bot._client.on("explosion", (p: { center?: { x: number; y: number; z: number }; x?: number; y?: number; z?: number }) => {
    const c = p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y as number, z: p.z as number } : null);
    if (!c || !bot.entity?.position) return;
    if (new Vec3(c.x, c.y, c.z).distanceTo(bot.entity.position.offset(0, 0.9, 0)) > BURST_NEAR || !ghastAbout(bot)) return;
    s.last = { t: Date.now(), counted: false };
  });
  bot.on("blockUpdate", (_old: unknown, now: { name?: string; position?: Vec3 } | null) => {
    if (!now?.position || (now.name !== "fire" && now.name !== "soul_fire") || !bot.entity?.position) return;
    const t = Date.now();
    if (!s.last || t - s.last.t > BURST_MS || s.last.counted) return;
    if (fireAtFeet(bot.entity.position, now.position)) countBurst(s, "fire", t);
  });
  bot.on("death", () => {
    s.bursts.length = 0;
    s.dodges.length = 0;
    s.fireHurts.length = 0;
    s.last = null;
  });
}

/** A dodge from a ghast begun now (ghastDodge.ts: the step aside, the walk out of its sight). */
export function noteGhastDodge(bot: Bot, now = Date.now()): void {
  const s = stateOf(bot);
  s.dodges.push(now);
  prune(s.dodges, now);
}

/**
 * Why the dodges count as no way out, or null: within PINNED_MS before `now`, PINNED_BURSTS or more of a ghast's bursts at the
 * bot (a hit, or a fire at its feet) and PINNED_DODGES or more dodges from it. Pure.
 */
export function pinnedWhy(bursts: readonly GhastBurst[], dodges: readonly number[], now: number): string | null {
  const b = bursts.filter((x) => x.t <= now && now - x.t <= PINNED_MS);
  const d = dodges.filter((t) => t <= now && now - t <= PINNED_MS);
  if (b.length < PINNED_BURSTS || d.length < PINNED_DODGES) return null;
  const hits = b.filter((x) => x.how === "hit").length;
  const fires = b.length - hits;
  const what = [hits ? `${hits} hitting it` : "", fires ? `${fires} setting fire at its feet` : ""].filter(Boolean).join(", ");
  return `no way out by count: ${b.length} of the ghast's bursts (${what}) and ${d.length} dodges from it in the last ${PINNED_MS / 1000} s, still in its sight: the fireball hit back`;
}

/** 12b: the bot pinned by a ghast's fire (pinnedWhy on what the body counted), or null. */
export function pinnedByGhast(bot: Bot, now = Date.now()): string | null {
  const s = states.get(bot);
  return s ? pinnedWhy(s.bursts, s.dodges, now) : null;
}

/** The bursts counted lately (for the tests and the trace). */
export function ghastBursts(bot: Bot): GhastBurst[] {
  return (states.get(bot)?.bursts ?? []).slice();
}

/**
 * 12b: whether the meal now is the one that heals, not the smallest for the hunger gap (8z's rule): the bot burning (the flag,
 * or a fire hurt within FIRE_HURT_MS) with its health falling (a loss within FALLING_MS) at BURN_MEAL_HEALTH or under. At a
 * full bar the healing runs on saturation (1 a half second while it lasts), under it 1 in 4 s: z11e-s1 ate a melon slice
 * (saturation 1.2, some 0.8 health) at food 19 and health 9.5 while burning 1 a second. Pure.
 */
export function burningMealWhy(burning: boolean, lastFireHurtAgo: number, health: number, lostLately: number): string | null {
  if (health > BURN_MEAL_HEALTH || lostLately <= 0) return null;
  if (!burning && !(lastFireHurtAgo <= FIRE_HURT_MS)) return null;
  return `burning at health ${Math.round(health * 10) / 10}/20: the meal with the most saturation (it heals at a full bar)`;
}

/** burningMealWhy for the bot now. */
export function burningMealWanted(bot: Bot, now = Date.now()): string | null {
  if (!bot.entity) return null;
  const hurts = states.get(bot)?.fireHurts ?? [];
  const ago = hurts.length > 0 ? now - hurts[hurts.length - 1] : Infinity;
  return burningMealWhy(onFire(bot.entity), ago, bot.health, healthLost(bot, FALLING_MS));
}
