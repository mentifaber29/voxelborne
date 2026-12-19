// lis1 (listenerRoom.ts): the listeners a body leaves on its bot, counted with no server: mineflayer's own plugins on a
// client that is an emitter and nothing else, the whole Body built on that bot, its reflexes started. What the round
// found there and what these tests hold: the bound is set before the first listener (no warning of Node's at a start,
// where every agent printed two), what stays for good leaves room under the bound, and the reflexes stopped and
// started again leave nothing behind. Counted on 2026-12-15: 24 on physicsTick and 24 on death once the reflexes run;
// eight more modules hook in on death at their first use in a game (cook, chickens, endermen, legLogs, nightBed,
// lavaEscape, strikeLog, playerFoe), which a bot with no world never comes to.
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { Body } from "./body";
import { LISTENER_ROOM, giveListenersRoom } from "./listenerRoom";

/**
 * What the bound keeps free above the listeners that are there once the reflexes run: the modules that hook in at their
 * first use (eight on death today) and a skill's own while it runs (a walk's tick count, a pillar's step, a fight's look).
 * A count above LISTENER_ROOM less this fails the test: count again, then raise LISTENER_ROOM on purpose.
 */
const ROOM_KEPT = 16;

/** A bot of mineflayer's with all its plugins and no connection: its client is an emitter that sends nothing. */
async function botInMemory(): Promise<{ bot: Bot; client: EventEmitter }> {
  const quiet = (): void => undefined;
  const client: EventEmitter = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    state: "play",
    username: "Probe",
    write: quiet,
    writeChannel: quiet,
    registerChannel: quiet,
    unregisterChannel: quiet,
    chat: quiet,
    end: quiet,
    socket: { listeners: () => [] }
  });
  const bot = mineflayer.createBot({ client: client as never, username: "Probe", version: "1.21.11", physicsEnabled: false, logErrors: false });
  // The plugins go in at inject_allowed, a turn of the loop after createBot.
  await once(bot as unknown as EventEmitter, "inject_allowed");
  await new Promise((resolve) => setImmediate(resolve));
  return { bot, client };
}

/** Every event of the emitter with its number of listeners, as one line that two states can be compared by. */
function counts(emitter: EventEmitter): string {
  return emitter
    .eventNames()
    .map((name) => `${String(name)}=${emitter.listenerCount(name)}`)
    .sort()
    .join(" ");
}

function most(emitter: EventEmitter): { name: string; count: number } {
  let top = { name: "", count: 0 };
  for (const name of emitter.eventNames()) {
    const count = emitter.listenerCount(name);
    if (count > top.count) top = { name: String(name), count };
  }
  return top;
}

/** Node's leak warnings while `during` ran. Node emits one a turn of the loop after the listener that was too many. */
async function leakWarnings(during: () => void | Promise<void>): Promise<string[]> {
  const seen: string[] = [];
  const note = (warning: Error): void => {
    if (warning.name === "MaxListenersExceededWarning") seen.push(warning.message);
  };
  process.on("warning", note);
  try {
    await during();
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    process.removeListener("warning", note);
  }
  return seen;
}

/** Ends what a body left running on a bot in memory, so that the test's process ends by itself. */
async function end(body: Body, bot: Bot): Promise<void> {
  body.reflexes.stop();
  await body.reflexes.settled();
  (bot as unknown as EventEmitter).emit("end", "the test is over");
}

test("the bound is raised to LISTENER_ROOM and never lowered", () => {
  const low = new EventEmitter();
  giveListenersRoom(low);
  assert.equal(low.getMaxListeners(), LISTENER_ROOM);
  const high = new EventEmitter();
  high.setMaxListeners(LISTENER_ROOM + 20);
  giveListenersRoom(high);
  assert.equal(high.getMaxListeners(), LISTENER_ROOM + 20);
});

test("a body built and its reflexes started: no leak warning of Node's, and every event keeps room under the bound", async () => {
  const { bot, client } = await botInMemory();
  const emitter = bot as unknown as EventEmitter;
  let body: Body | null = null;
  const warnings = await leakWarnings(() => {
    body = new Body(bot, { reflexes: false });
    body.reflexes.start();
  });
  try {
    assert.deepEqual(warnings, [], "a listener was added above the bound of its time: the bound is set too late or is too low");
    assert.equal(emitter.getMaxListeners(), LISTENER_ROOM);
    const top = most(emitter);
    assert.ok(top.count >= 20, `the body's listeners are counted (${top.name}: ${top.count}); with far fewer this bot is not what an agent's is`);
    assert.ok(
      top.count <= LISTENER_ROOM - ROOM_KEPT,
      `${top.count} listeners on ${top.name} leave less than ${ROOM_KEPT} under the bound of ${LISTENER_ROOM}: count them (${counts(emitter)}) and raise LISTENER_ROOM`
    );
    // The client's events have Node's own bound of 10 in a game too: nothing of the body's comes near it.
    const clientTop = most(client);
    assert.ok(clientTop.count <= 10, `${clientTop.count} listeners on the client's ${clientTop.name}`);
  } finally {
    await end(body!, bot);
  }
});

test("the reflexes stopped and started again leave no listener behind", async () => {
  const { bot } = await botInMemory();
  const emitter = bot as unknown as EventEmitter;
  const body = new Body(bot, { reflexes: false });
  try {
    const built = counts(emitter);
    body.reflexes.start();
    const running = counts(emitter);
    assert.notEqual(running, built, "the reflexes add listeners of their own");
    let stopped: string | null = null;
    for (let round = 1; round <= 3; round++) {
      body.reflexes.stop();
      await body.reflexes.settled();
      stopped ??= counts(emitter);
      assert.equal(counts(emitter), stopped, `stopped, round ${round}`);
      body.reflexes.start();
      assert.equal(counts(emitter), running, `started again, round ${round}`);
    }
  } finally {
    await end(body, bot);
  }
});
