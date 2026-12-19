import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/**
 * Round pvp1 (docs/phases/pvp1.md), the owner's word of 2026-12-08: "what I'm also still missing a bit is the standard
 * behaviour of other normal players as an entity. when, for example, he is hit by a real player, that player should not be
 * classed as an enemy right away, but at least he should hit back once ... when he is attacked very often by a player in a
 * short time, that player is then regarded as an enemy for the next 5-10 minutes or so and he then uses normal mob behaviour
 * accordingly"; and: "make sure that the normal behaviour against mobs etc. is not affected by this, so the new behaviour here
 * then only applies against real players".
 *
 * Before it a player was nothing to the body: threats.ts leaves a player out of the provoked ones, no reflex answers a
 * player's hit, and the damage event names nobody. A player could beat the bot to death while it mined.
 *
 * What this file keeps, per bot, and only for a bot it was turned on for (`watchPlayerHits`; `npm run agent` does, an eval
 * run does not, and a bot it is off for is as before, word for word):
 * - every hit of a real player, by name (the server names who hurt the bot; for an arrow the one who shot it). Never an
 *   agent's: the bot itself, a teammate, an agent of its team (`isAgent`), whose sweep in a fight beside it is no attack;
 * - a player whose hits come thick (FOE_RULES: 4 within 30 s) is a foe for five minutes, each further hit beginning the
 *   five minutes anew. A foe is "hostile" to observe.ts (kindOf), so that every reflex that answers a hostile mob answers
 *   it: the defend, the shield, the flight at low health, the meal. Nothing else of the reflexes knows of players;
 * - a foe is one no longer when its time is over, when it died, when the bot died (it begins anew at its spawn, with
 *   nothing, and no fight goes on from there), or when the model says so (`regardPlayer`, the brain's regard_player);
 * - the one blow back at a hit of a player who is no foe is the reflexes' (reflexes.ts strikeBack, `strikeBackWhyNot`
 *   here): where the bot stands, with what it holds, beside a program that goes on. It is struck as the hit comes
 *   (PLAYER_HIT_EVENT), before the hit's push has carried the bot out of reach (the server test: 2 blocks back from a
 *   punch, the player 4 off by the next look), and tried on for 2.5 s when the hand was not free then.
 *
 * The decisions are pure (`countHit`, `strikeBackWhyNot`) and tested in playerFoe.test.ts; the server test
 * playerFoe.itest.ts has a second player strike the bot.
 */

/** When a player's hits make it a foe, and for how long. The brain's model may say otherwise for one player (regardPlayer). */
export const FOE_RULES = { hits: 4, withinMs: 30_000, foeMs: 5 * 60_000 };
/** The longest the model may name a player a foe for at once. */
export const MAX_FOE_MS = 30 * 60_000;
/** A hit is struck back at within this long (the bot is in the air for the first half second of it: the hit's push). */
export const STRIKE_BACK_WITHIN_MS = 2_500;

/** The bot's own event for each hit of a real player (`PlayerHit`), emitted as the hit is counted. */
export const PLAYER_HIT_EVENT = "voxelborne_player_hit";

/** One hit of a player, as the body tells it on. */
export interface PlayerHit {
  /** The player's name, and its entity. */
  by: string;
  id: number;
  t: number;
  /** Its hits within the rules' window, this one included. */
  hits: number;
  /** A foe now; `became`: by this hit. */
  foe: boolean;
  became: boolean;
  /** How long it stays one, when it is. */
  msLeft: number;
}

interface PlayerRecord {
  name: string;
  /** The times of its hits within the window, oldest first. */
  hits: number[];
  foeUntil: number;
}

interface FoeState {
  on: boolean;
  isAgent: (name: string) => boolean;
  onHit: (hit: PlayerHit) => void;
  onEnd: (player: string, why: string) => void;
  players: Map<string, PlayerRecord>;
  last: PlayerHit | null;
  /** The time of the last hit a blow back answered (or was given up for). */
  answered: number;
  watching: boolean;
}

const states = new WeakMap<Bot, FoeState>();

function stateOf(bot: Bot): FoeState {
  let state = states.get(bot);
  if (!state) {
    state = { on: false, isAgent: () => false, onHit: () => undefined, onEnd: () => undefined, players: new Map(), last: null, answered: 0, watching: false };
    states.set(bot, state);
  }
  return state;
}

/**
 * Pure: one more hit of this player at `now`. Its hits within the window counted; a foe from the rules' number on, for
 * the rules' time from this hit; a foe already stays one for that long from this hit.
 */
export function countHit(record: { hits: number[]; foeUntil: number }, now: number, rules: { hits: number; withinMs: number; foeMs: number } = FOE_RULES): { hits: number; foe: boolean; became: boolean; msLeft: number } {
  record.hits = [...record.hits.filter((t) => now - t <= rules.withinMs), now];
  const was = record.foeUntil > now;
  const foe = was || record.hits.length >= rules.hits;
  if (foe) record.foeUntil = Math.max(record.foeUntil, now + rules.foeMs);
  return { hits: record.hits.length, foe, became: foe && !was, msLeft: foe ? record.foeUntil - now : 0 };
}

export interface PlayerHitsOptions {
  /** Another agent (the bot's team, the agents of its process): its hits are no player's. Default: nobody is one. */
  isAgent?: (name: string) => boolean;
  /** Every hit of a real player, as it comes. */
  onHit?: (hit: PlayerHit) => void;
  /** A foe is one no longer: its time is over, it died, the bot died, or the brain said so. */
  onEnd?: (player: string, why: string) => void;
}

/** Turns the watch on for this bot (once; a second call renews who is an agent and who hears). Off, nothing here acts. */
export function watchPlayerHits(bot: Bot, options: PlayerHitsOptions = {}): void {
  const state = stateOf(bot);
  state.on = true;
  if (options.isAgent) state.isAgent = options.isAgent;
  if (options.onHit) state.onHit = options.onHit;
  if (options.onEnd) state.onEnd = options.onEnd;
  if (state.watching) return;
  state.watching = true;
  // The bot died: it begins anew at its spawn with nothing; no fight goes on from there.
  bot.on("death", () => endAll(bot, "you died"));
  // The foe died (by the bot's hand or not): done with.
  bot.on("entityDead", (entity: Entity) => {
    if (!entity || entity === bot.entity || String((entity as { type?: unknown }).type ?? "") !== "player") return;
    const name = entity.username;
    if (name) endFoe(bot, name, "it died");
  });
}

/** Whether the watch is on for this bot. */
export function playerHitsWatched(bot: Bot): boolean {
  return states.get(bot)?.on === true;
}

function endFoe(bot: Bot, player: string, why: string): boolean {
  const state = stateOf(bot);
  const record = state.players.get(player.toLowerCase());
  if (!record) return false;
  const was = record.foeUntil > Date.now();
  state.players.delete(player.toLowerCase());
  if (was) state.onEnd(record.name, why);
  return was;
}

function endAll(bot: Bot, why: string): void {
  const state = stateOf(bot);
  for (const record of [...state.players.values()]) endFoe(bot, record.name, why);
  state.players.clear();
  state.last = null;
}

/**
 * threats.ts tells every entity that hurt the bot: a real player's hit is counted here (null for anything else: the
 * watch off, no player, an agent, the bot itself).
 */
export function notePlayerHit(bot: Bot, source: Entity, now = Date.now()): PlayerHit | null {
  const state = states.get(bot);
  if (!state?.on || source === bot.entity || String((source as { type?: unknown }).type ?? "") !== "player") return null;
  const name = source.username;
  if (!name || name === bot.username || state.isAgent(name)) return null;
  const key = name.toLowerCase();
  let record = state.players.get(key);
  if (!record) state.players.set(key, (record = { name, hits: [], foeUntil: 0 }));
  const hit: PlayerHit = { by: name, id: source.id, t: now, ...countHit(record, now) };
  state.last = hit;
  state.onHit(hit);
  // For the reflexes' blow back, at once: the hit's push has not moved the bot yet, and the player is in reach still.
  (bot as unknown as { emit(event: string, hit: PlayerHit): void }).emit(PLAYER_HIT_EVENT, hit);
  return hit;
}

/** Whether this entity is a player the bot treats as a foe now (observe.ts: "hostile" to every reflex). */
export function isPlayerFoe(bot: Bot, entity: { type?: unknown; username?: string } | undefined, now = Date.now()): boolean {
  const state = states.get(bot);
  if (!state?.on || !entity || String(entity.type ?? "") !== "player" || !entity.username) return false;
  const record = state.players.get(entity.username.toLowerCase());
  if (!record || record.foeUntil === 0) return false;
  if (record.foeUntil > now) return true;
  // Its time is over: told once.
  record.foeUntil = 0;
  record.hits = [];
  state.onEnd(record.name, "its time is over");
  return false;
}

/** The players that are foes now, with how long each stays one. */
export function playerFoes(bot: Bot, now = Date.now()): Array<{ player: string; msLeft: number }> {
  const state = states.get(bot);
  if (!state?.on) return [];
  return [...state.players.values()].filter((r) => r.foeUntil > now).map((r) => ({ player: r.name, msLeft: r.foeUntil - now }));
}

/**
 * The brain's word on one player (its regard_player): a foe from now for `minutes` (5 when null, 30 at most), or a foe
 * no longer with its hits forgotten. What was done, as a line for the model; "error: ..." when it cannot be.
 */
export function regardPlayer(bot: Bot, player: string, as: "foe" | "friend", minutes: number | null, now = Date.now()): string {
  const state = states.get(bot);
  if (!state?.on) return "error: this body does not keep track of players' hits.";
  const name = player.trim();
  if (!name) return "error: player is needed.";
  if (name.toLowerCase() === (bot.username ?? "").toLowerCase() || state.isAgent(name)) return `error: ${name} is an agent like you, never a foe: its hit in a fight beside you was no attack.`;
  const key = name.toLowerCase();
  if (as === "friend") {
    const record = state.players.get(key);
    const was = !!record && record.foeUntil > now;
    state.players.delete(key);
    if (state.last && state.last.by.toLowerCase() === key) state.last = null;
    if (was && record) state.onEnd(record.name, "you said so");
    return was ? `${name} is no foe any more, and its hits are forgotten: your body leaves it alone again.` : `${name} was no foe; its hits are forgotten.`;
  }
  const ms = Math.min(MAX_FOE_MS, Math.max(60_000, Math.round((minutes ?? FOE_RULES.foeMs / 60_000) * 60_000)));
  let record = state.players.get(key);
  if (!record) state.players.set(key, (record = { name, hits: [], foeUntil: 0 }));
  record.foeUntil = now + ms;
  return `${name} is a foe for the next ${Math.round(ms / 60_000)} minutes: your body fights it when it is at hand, as a hostile mob, and runs at low health. It ends by itself then, when ${name} or you die, or when you call this with friend.`;
}

/** The last hit of a player (for the blow back), or null. */
export function lastPlayerHit(bot: Bot): PlayerHit | null {
  return states.get(bot)?.last ?? null;
}

/** The time of the last hit a blow back answered or was given up for. */
export function playerHitAnswered(bot: Bot): number {
  return states.get(bot)?.answered ?? 0;
}

/** The blow back at the hit of time `t` is done with (struck, or given up): not tried again. */
export function strikeBackDone(bot: Bot, t: number): void {
  const state = states.get(bot);
  if (state) state.answered = Math.max(state.answered, t);
}

export interface StrikeBackRead {
  hit: { t: number; foe: boolean } | null;
  now: number;
  /** The time of the last hit answered. */
  answered: number;
  /** The player's entity is there and alive. */
  there: boolean;
  /** In the hand's reach and in sight (vanilla.ts entityInReach). */
  inReach: boolean;
  /** A reaction has the body, or a fight runs. */
  reacting: boolean;
  fighting: boolean;
  /** The hand is at something (a block dug or placed, a meal, the bow, the shield up). */
  handBusy: boolean;
  /** The sword's sweep would hit a neutral mob beside the player. */
  sweepsANeutral: boolean;
  /** In the air while a program has the body (a jump of its walk: the turn would steer it). Between programs the air is the hit's own push. */
  airborne: boolean;
}

/**
 * Pure: why the bot does not strike the player back now, or null when it does. One blow a hit, where the bot stands, as
 * a player who is punched turns and punches back; a foe is the reflexes' fight, not this.
 */
export function strikeBackWhyNot(r: StrikeBackRead): string | null {
  if (!r.hit) return "no hit of a player";
  if (r.hit.t <= r.answered) return "answered already";
  if (r.now - r.hit.t > STRIKE_BACK_WITHIN_MS) return "too long ago";
  if (r.hit.foe) return "a foe: the reflexes fight it";
  if (!r.there) return "the player is gone";
  if (r.reacting) return "a reaction has the body";
  if (r.fighting) return "a fight runs";
  if (r.airborne) return "in the air";
  if (r.handBusy) return "the hand is busy";
  if (!r.inReach) return "out of reach";
  if (r.sweepsANeutral) return "the sweep would hit a neutral mob";
  return null;
}
