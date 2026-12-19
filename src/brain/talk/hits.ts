/**
 * Round pvp1 (docs/phases/pvp1.md, src/body/playerFoe.ts): a real player's hit, on the brain's side. The body counts the
 * hits, strikes back once and treats a player whose hits come thick as a foe for some minutes, all by itself. Here the
 * hit becomes something the model reads and answers: a line of that player in the agent's ear (ChatDesk: `HeardLine.hit`),
 * so that it goes the way a spoken line goes: answered at once beside the work (chat5), in a chat turn while the agent
 * waits, or at the task's next turn. The model says something to the player in its own voice, and with regard_player
 * it may overrule the body's count for one player.
 *
 * `npm run agent` has it on (BRAIN_PLAYER_HITS); an eval run has it off: no watch in the body, no line, no tool, every
 * request as before.
 */

export const PLAYER_HITS_ENV = "BRAIN_PLAYER_HITS";

/** BRAIN_PLAYER_HITS read: `on` or `off`; unset, the caller's fallback. A wrong value stops the start. */
export function playerHitsSetting(env: NodeJS.ProcessEnv, fallback: boolean): boolean {
  const raw = (env[PLAYER_HITS_ENV] ?? "").trim().toLowerCase();
  if (raw && raw !== "on" && raw !== "off") throw new Error(`${PLAYER_HITS_ENV} must be on or off, got "${raw}"`);
  return raw ? raw === "on" : fallback;
}

/** A player's hits cost a model call at most this often, but for the hit that makes it a foe; a foe's hits cost none. */
export const HIT_CALL_EVERY_MS = 20_000;

/** How a hit stands in the conversation kept with that player. */
export const HIT_MARK = "[no words: hit you]";

/** What the model is told with a hit, in a task's context and in a chat turn alike. Model-facing text: measure a change. */
export const HIT_GUIDE =
  "A hit is no chat line: your body felt it and tells you. Your body acts on it by itself: it strikes a player who hits you back once, and a player whose hits come thick (4 within half a minute) is a foe to it for five minutes: it fights them when they are at hand, as it fights a hostile mob, and runs at low health. So you need not fight or flee yourself. Say one short line to that player with say (whisper false: they did not write to you), in your own way: that they should stop it, or what fits what you know of them and of the hits so far. With regard_player you may overrule your body for that player: friend when it was plainly a slip or a joke or they said sorry (a foe's time ends and the hits are forgotten); foe when they plainly mean harm, and when they asked you for a fight (then give them the fight: foe). Otherwise do not call it: your body's own count holds.";

/**
 * The language of the line to a player who hit the bot and wrote nothing to it: the owners' latest words to the agents
 * (measured: with nothing of theirs to go by the model answered in the language of these instructions).
 */
export const hitLanguage = (player: string, words: string): string => `${player} wrote nothing to you. Say your line in the language of the latest words a player wrote to you and your team: ${JSON.stringify(words.slice(0, 200))}.`;

/** A real player's hit as the model reads it: in a program's result, and as that player's line. */
export function struckLine(e: { by: string; hits: number; foe: boolean; became: boolean; minutes: number; health: number }): string {
  const count = e.hits === 1 ? "its first hit in the last half minute" : `${e.hits} hits in the last half minute`;
  const stance = e.became
    ? `your body treats ${e.by} as a foe for the next ${e.minutes} minutes from now on: it fights ${e.by} when at hand as it fights a hostile mob, and runs at low health`
    : e.foe
      ? `${e.by} is a foe for ${e.minutes} more minutes: your body fights it by itself`
      : "no foe: your body strikes back once when it can, and goes on";
  return `the player ${e.by} hit you (${count}), health ${Math.round(e.health * 10) / 10}/20; ${stance}`;
}
