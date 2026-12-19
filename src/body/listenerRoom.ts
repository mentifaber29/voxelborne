// lis1: how many listeners one event of a bot may have before Node warns of a leak: one number, set before the body's
// first listener. Every start of an agent printed two warnings, "11 physicsTick listeners ... MaxListeners is 10" and
// "25 death listeners ... MaxListeners is 24" (the records of w7b, 5p, 25e, mrg2 and ag2 name them, none looked into
// them). Neither was a leak. About every module of the body keeps one listener a bot on physicsTick and one on death
// (what it knows is forgotten at a death): counted on a bot made in memory (listenerRoom.test.ts), 24 of each once the
// reflexes run, and about 32 on death when the modules that hook in at their first use have. The bound was raised in
// two places in the middle of the setup: nav.ts to 20, one listener after the 11th, and doorWalk.ts to 24, the very
// count. And Node warns once for an event of an emitter, whatever is added after: with the warning spent at the start,
// a real leak on those two events (5p's refused digs left 230 dig listeners) would have shown nothing more.
// So the bound is set first and has room above what is counted, and the test holds the counts under it: the body's
// listeners are told by the test, a leak in a game by the warning.

/** The listeners an event of a bot may have before Node's warning: the body's own (about 32 at most) with room for a skill's. */
export const LISTENER_ROOM = 48;

/** Raises the bot's bound to LISTENER_ROOM (never lowers it). Call it before the first listener of a body or of the navigation. */
export function giveListenersRoom(bot: { getMaxListeners(): number; setMaxListeners(n: number): unknown }): void {
  if (bot.getMaxListeners() < LISTENER_ROOM) bot.setMaxListeners(LISTENER_ROOM);
}
