import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { golemLetBe } from "./golemPhase";
import { notePlayerHit } from "./playerFoe";
import { bookAfter, freshBook, wolfAngerKnobs, wolfMarked, wolfStillAngry, type AngerBook } from "./wolfAnger";

/**
 * Mobs that leave the bot alone until it hits them (or, for endermen, looks at them). Attacking
 * one of them is how a walk through the Nether turns into a fight with twenty zombified piglins.
 * Piglins are on the list only while the bot wears a piece of gold armour.
 */
export const NEUTRAL = new Set(["zombified_piglin", "enderman", "piglin"]);
/** These alert every one of their kind nearby when one of them is hit. 7o: a wolf's pack, a bee's swarm (the game's alert to the others). */
const GROUP_ANGER = new Set(["zombified_piglin", "wolf", "bee"]);
const GROUP_RANGE = 24;
/**
 * 7o: mobs the game does not file as hostile that fight back once the bot hurts them (vanilla's hurt-by target): hostile
 * from the bot's hit on, not only from their first blow (5s). A polar bear's cub fights nothing itself, but every adult
 * polar bear within CUB_ALERT of it turns on the bot (its hurt-by goal alerts the adults only).
 */
const FIGHT_BACK = new Set(["polar_bear", "wolf", "bee", "llama", "trader_llama", "panda", "dolphin", "iron_golem"]);
const CUB_ALERT = 20;
/**
 * 15i (z15i-s11, 257.8 min, "slain by Warden" in a cave beside a stronghold at y -41, full iron and a shield, the line
 * 20e3637f): the defend reflex took a warden 3.4 off for a mob like any other; its first blow took 20 to 8.5 with the
 * shield down, the low-health flight began at 1.9 off, and the second blow killed 1.1 s after the first. A warden (500
 * health; its blow 30 on normal, 16 on easy, 11.5 of that through full iron; its hit disables a shield as an axe's does;
 * its sonic boom reaches 15 across through armour and shield) is fought by no player. The mobs no reflex ever fights:
 * run from at once (reflexes.ts, the warden's flight), never a target of the defend, the fights at hand or the answer to
 * a hit. `wardenKnobs.flee` off: the line's (a warden a mob like any other). Measured: docs/phases/15i.md.
 */
export const NEVER_FOUGHT: ReadonlySet<string> = new Set(["warden"]);
export const wardenKnobs = { flee: true };

/** 15i (pure): a mob no reflex fights, only runs from (NEVER_FOUGHT, behind wardenKnobs.flee). */
export function neverFought(name: string | undefined): boolean {
  return wardenKnobs.flee && !!name && NEVER_FOUGHT.has(name);
}

/** Hostile mobs that the game data files under "mob" or "animal" (observe.ts kindOf; 28a2: moved here, neutralSwing.ts reads it too). */
export const HOSTILE_BY_NAME: ReadonlySet<string> = new Set(["slime", "magma_cube", "phantom", "ghast", "hoglin", "shulker", "ender_dragon", "wither"]);

/** How long a neutral mob that hit the bot (and its group) counts as hostile. */
const PROVOKED_MS = 30000;

export interface Attacker {
  id: number;
  name: string;
  t: number;
}

/** An entity that died, kept a while after its body is gone so a late attack on it can be answered. */
export interface Death {
  name: string;
  position: { x: number; y: number; z: number };
  t: number;
}

interface ThreatState {
  /** Entity id -> until when it counts as hostile. */
  provoked: Map<number, number>;
  lastAttacker: Attacker | null;
  /** 6a: every hit by an entity the server named, newest last (the last HIT_MEMORY_MS). */
  hits: Attacker[];
  /** Entity id -> its death. The body lies there for about a second after it. */
  dead: Map<number, Death>;
  watchingDeaths: boolean;
  /** wolf1 (wolfAnger.ts): a provoked wolf's anger mark since its cause, by entity id. */
  wolfBooks: Map<number, AngerBook>;
}

const states = new WeakMap<Bot, ThreatState>();
/** How long a death is remembered after it happened. */
const DEATH_MEMORY_MS = 30000;
/** How long the hits are kept (6a). */
const HIT_MEMORY_MS = 30000;

/** Marks an entity hostile until `until`; wolf1: a wolf's anger book begins anew at the cause (wolfAnger.ts). */
function provokedUntil(bot: Bot, state: ThreatState, entity: Entity, until: number): void {
  state.provoked.set(entity.id, until);
  if (entity.name === "wolf") state.wolfBooks.set(entity.id, freshBook(wolfMarked(bot, entity)));
}

function stateOf(bot: Bot): ThreatState {
  let state = states.get(bot);
  if (!state) {
    state = { provoked: new Map(), lastAttacker: null, hits: [], dead: new Map(), watchingDeaths: false, wolfBooks: new Map() };
    states.set(bot, state);
  }
  return state;
}

/**
 * One listener per bot for every death it sees. A dying mob stays in bot.entities for about a
 * second; in that second it is no target and no threat. Before this a program's own kill was
 * interrupted by the defend reflex fighting the body (41 of 55 interrupted fight programs in 4a's
 * Nether runs), and a program attacking a mob a reflex had just killed got "went out of sight".
 */
export function trackDeaths(bot: Bot): void {
  const state = stateOf(bot);
  if (state.watchingDeaths) return;
  state.watchingDeaths = true;
  bot.on("entityDead", (entity: Entity) => {
    if (!entity || entity === bot.entity) return;
    const now = Date.now();
    state.dead.set(entity.id, { name: entity.name ?? "unknown", position: { x: entity.position.x, y: entity.position.y, z: entity.position.z }, t: now });
    for (const [id, death] of state.dead) if (now - death.t > DEATH_MEMORY_MS) state.dead.delete(id);
  });
  // pvp1 (playerFoe.itest.ts): a player that died comes back under the entity id it had (a mob's id never comes back), and
  // stayed dead to everything that asks here: no entity near, no threat. A foe killed once that came back and struck was
  // nothing to the reflexes. Spawned again, a player is no dead body.
  bot.on("entitySpawn", (entity: Entity) => {
    if (entity && String((entity as { type?: unknown }).type ?? "") === "player") state.dead.delete(entity.id);
  });
}

/** True for an entity that has died, whether or not its body is still there. */
export function isDead(bot: Bot, entity: Entity | { id: number; health?: number }): boolean {
  if (stateOf(bot).dead.has(entity.id)) return true;
  return typeof entity.health === "number" && entity.health <= 0;
}

/** The death of the entity with this id, if the bot saw it in the last 30 s. */
export function deathOf(bot: Bot, id: number): Death | null {
  return stateOf(bot).dead.get(id) ?? null;
}

/**
 * Remembers who hurt the bot. Since 1.20 the server says so with every hit (for an arrow or a
 * fireball: the one who shot it), so the reflexes fight the attacker rather than whatever
 * happens to stand nearest, and a neutral mob turns hostile only once it has attacked.
 */
export function trackAttackers(bot: Bot): void {
  const state = stateOf(bot);
  trackDeaths(bot);
  bot.on("entityHurt", (entity: Entity, source?: Entity) => {
    // The bot hurt a neutral mob (a sword, an arrow that hit the wrong one): it and its group are angry now.
    // 7o: one that fights back (FIGHT_BACK) the same; a polar bear's cub sets the adults about on the bot instead.
    if (source === bot.entity && entity && entity !== bot.entity && (NEUTRAL.has(entity.name ?? "") || FIGHT_BACK.has(entity.name ?? ""))) {
      provoke(bot, entity);
      return;
    }
    if (entity !== bot.entity || !source || source === bot.entity) return;
    const name = source.name ?? "unknown";
    const now = Date.now();
    // pvp1 (playerFoe.ts): a real player's hit counted by its name, for a bot the watch is on for; nothing else changes here.
    notePlayerHit(bot, source, now);
    state.lastAttacker = { id: source.id, name, t: now };
    state.hits.push(state.lastAttacker);
    while (state.hits.length > 0 && now - state.hits[0].t > HIT_MEMORY_MS) state.hits.shift();
    // 5s: an animal or another mob the game does not file as hostile that attacks the bot (a polar
    // bear by its cub, a wolf, a goat, a bee, a llama's spit) is hostile for 30 s too, like a neutral
    // one (5s's third r1 run: "slain by Polar Bear", 23 health in 18 hits with the kit, the reflexes
    // never acting: a polar bear is an animal to them). Not a player. 7o: an iron golem too (before, never: "no fight to
    // seek, it hits for up to 21"; three blows unanswered, the answer_hit reflex fought it): the reflexes run from it
    // (reflexes.ts ALWAYS_FLEE), never fight it.
    const type = String((source as { type?: unknown }).type ?? "");
    if (!NEUTRAL.has(name)) {
      if (type !== "player" && type !== "hostile") provokedUntil(bot, state, source, now + PROVOKED_MS);
      return;
    }
    state.provoked.set(source.id, now + PROVOKED_MS);
    if (GROUP_ANGER.has(name)) {
      for (const other of Object.values(bot.entities)) {
        if (other.name === name && other.position && other.position.distanceTo(source.position) <= GROUP_RANGE) state.provoked.set(other.id, now + PROVOKED_MS);
      }
    }
  });
  // wolf1 (wolfAnger.ts): every metadata update of a provoked wolf reads its anger mark, so a gap between two reads is seen.
  bot.on("entityUpdate", (entity: Entity) => {
    if (!entity || entity.name !== "wolf") return;
    const book = state.wolfBooks.get(entity.id);
    if (book) state.wolfBooks.set(entity.id, bookAfter(book, wolfMarked(bot, entity)));
  });
}

/**
 * Marks a mob the bot itself attacks as hostile for the reflexes: an enderman or zombified
 * piglin hit by the bot fights back, and the reflexes must defend against it, not ignore it.
 */
export function provoke(bot: Bot, entity: Entity): void {
  const state = stateOf(bot);
  const until = Date.now() + PROVOKED_MS;
  const name = entity.name ?? "";
  // 7o: a polar bear's cub (its baby flag, metadata index 16): the adults within CUB_ALERT, not the cub.
  if (name === "polar_bear" && (entity.metadata as unknown[] | undefined)?.[16] === true) {
    for (const other of Object.values(bot.entities)) {
      if (other.name === name && other !== entity && (other.metadata as unknown[] | undefined)?.[16] !== true && other.position && entity.position && other.position.distanceTo(entity.position) <= CUB_ALERT) provokedUntil(bot, state, other, until);
    }
    return;
  }
  provokedUntil(bot, state, entity, until);
  if (GROUP_ANGER.has(name)) {
    for (const other of Object.values(bot.entities)) {
      if (other.name === name && other.position && other.position.distanceTo(entity.position) <= GROUP_RANGE) provokedUntil(bot, state, other, until);
    }
  }
}

/**
 * Tells a death from an entity merely going out of sight: the server announces a death with an
 * entity event before the body is removed, while an enderman that teleports far away (or a mob
 * that walks out of range) is removed without one.
 */
export function watchDeath(bot: Bot, entity: Entity): { dead(): boolean; gone(): boolean; dispose(): void } {
  // The per-bot registry knows deaths from before this watch started too.
  trackDeaths(bot);
  const present = (): boolean => bot.entities[entity.id] === entity && entity.isValid !== false;
  return {
    dead: () => isDead(bot, entity),
    gone: () => !isDead(bot, entity) && !present(),
    dispose: () => undefined
  };
}

/**
 * True while a neutral mob counts as hostile because it (or one of its group) attacked the bot. wolf1 (wolfAnger.ts,
 * wolfAngerKnobs.keep): a wolf past its 30 s while the game's anger mark has stood since the cause; none once the mark went.
 */
export function isProvoked(bot: Bot, entity: Entity): boolean {
  const state = stateOf(bot);
  const until = state.provoked.get(entity.id);
  if (until === undefined) return false;
  // golem1 (golemPhase.ts): in a task of the iron golem's mode, the bot's own golem and the one its skill fights now.
  if (golemLetBe(bot, entity)) return false;
  const now = Date.now();
  if (!wolfAngerKnobs.keep || entity.name !== "wolf") return until > now;
  const marked = wolfMarked(bot, entity);
  const book = bookAfter(state.wolfBooks.get(entity.id) ?? freshBook(false), marked);
  state.wolfBooks.set(entity.id, book);
  return wolfStillAngry({ until, now, marked, book });
}

/** The last entity that hurt the bot, if any. */
export function lastAttacker(bot: Bot): Attacker | null {
  return stateOf(bot).lastAttacker;
}

/** The hits by an entity the server named (a mob, a shooter) within the last `ms`, oldest first (6a). */
export function recentHits(bot: Bot, ms: number, now = Date.now()): Attacker[] {
  return stateOf(bot).hits.filter((h) => now - h.t <= ms);
}

/** Bit 0 of the first metadata field: the entity is burning. */
export function onFire(entity: Entity): boolean {
  const flags = (entity.metadata as unknown[] | undefined)?.[0];
  return typeof flags === "number" && (flags & 0x01) !== 0;
}
