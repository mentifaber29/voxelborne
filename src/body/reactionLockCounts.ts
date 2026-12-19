import type { Bot } from "mineflayer";

// Round rloop1 (reactionLock.ts): the three counts the watch of the reactions that circle reads, each only going up: every hurt
// the server deals the bot, every blow taken on the raised shield, every blow the bot sends at a mob. A file of its own with no
// import of the body's: vanilla.ts counts the blows dealt here, and reactionLockSigns.ts (which reads the bot through half the
// body) must not be loaded by it.

export interface LockCounts {
  hurts: number;
  blocked: number;
  dealt: number;
}

const countsOf = new WeakMap<Bot, LockCounts>();

/** The bot's counts, begun at zero the first time; `fresh` says whether this call began them. */
export function beginLockCounts(bot: Bot): { counts: LockCounts; fresh: boolean } {
  const known = countsOf.get(bot);
  if (known) return { counts: known, fresh: false };
  const counts: LockCounts = { hurts: 0, blocked: 0, dealt: 0 };
  countsOf.set(bot, counts);
  return { counts, fresh: true };
}

/** A blow the bot sent at a mob (vanilla.ts's hit). Nothing for a bot nobody watches. */
export function noteBlowDealt(bot: Bot): void {
  const counts = countsOf.get(bot);
  if (counts) counts.dealt += 1;
}

/** The counts as they stand; zeros for a bot nobody watches. */
export function lockCounts(bot: Bot): Readonly<LockCounts> {
  return countsOf.get(bot) ?? { hurts: 0, blocked: 0, dealt: 0 };
}
