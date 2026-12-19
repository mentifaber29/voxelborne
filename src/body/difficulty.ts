// Round 22e (docs/phases/22e.md): the server's difficulty as the client is told it. mineflayer reads the difficulty packet as an
// index into its names (lib/plugins/game.js: `difficultyNames[packet.difficulty]`), but 1.21.11's protocol sends the name itself
// (minecraft-data's mapper: "easy"), so `bot.game.difficulty` stays undefined for the whole run. fightOn.ts read every fight as
// on hard, its default for an unknown difficulty (22e's arena on easy: three zombies at 11 in full iron "need 15", the fight cut
// where the estimate on easy needs 9.6). The watch starts when the bot is made (src/eval/runner.ts connectBot, the test arena),
// as 21h's world watch does: the packet comes at the join, before "spawn", and again at a respawn and a change of dimension; the
// reflexes start it too, for a bot made elsewhere (from its next packet on).
import type { Bot } from "mineflayer";

/** The difficulties by their index (the protocol's and mineflayer's order). */
export const DIFFICULTIES = ["peaceful", "easy", "normal", "hard"] as const;

const told = new WeakMap<object, string>();

/** The name of a difficulty packet's value: the name itself (1.21.11), or its index (older protocols); null for anything else. */
export function difficultyName(value: unknown): string | null {
  if (typeof value === "string") return (DIFFICULTIES as readonly string[]).includes(value) ? value : null;
  if (typeof value === "number" && Number.isInteger(value)) return DIFFICULTIES[value] ?? null;
  return null;
}

/** 22e: the server's difficulty packets watched from now on (once per bot; nothing on a test's fake bot without a client). */
export function watchDifficulty(bot: object): void {
  const marked = bot as { __difficulty?: boolean; _client?: { on(event: string, listener: (packet: { difficulty?: unknown }) => void): void } };
  if (marked.__difficulty || !marked._client) return;
  marked.__difficulty = true;
  marked._client.on("difficulty", (packet) => {
    const name = difficultyName(packet?.difficulty);
    if (name) told.set(bot, name);
  });
}

/** 22e: the server's difficulty as it was told (watchDifficulty), else mineflayer's own reading where it has one, else null. */
export function difficultyOf(bot: Bot): string | null {
  return told.get(bot) ?? difficultyName((bot as { game?: { difficulty?: unknown } }).game?.difficulty);
}
