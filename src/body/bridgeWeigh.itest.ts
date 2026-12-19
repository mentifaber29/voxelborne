// The lava bridge weighed while the bot is in the air (5q, the coordinator's item from round 5t's n4
// run): goTo's weigh-up of a bridge against the way round (lavaBridge.ts, wayRound) searched for its
// 4 s in one piece and held the event loop 4,082 ms with the bot in the air at an edge; no position
// went to the server, which kicked the bot for flying. Here: a platform 96 wide in the sky over the
// void with a lava channel 12 wide across all of it (no way round, so the search runs its whole 4 s),
// the bot on the south shore; it jumps, and while it is in the air goTo the far side. Measured: the
// longest hold of the event loop while the bridge is weighed, a kick, and the walk across.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { forgetLavaBridgePause, lavaBridgeEvents } from "./lavaBridge";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { inventoryCount } from "./items";

let arena: Arena;
let kicked: string | null = null;

before(async () => {
  arena = await openArena("BridgeWeighBot");
  arena.body.reflexes.stop();
  arena.bot.on("kicked", (reason) => {
    kicked ??= JSON.stringify(reason);
  });
});

after(async () => {
  await clear().catch(() => undefined);
  await arena?.close();
});

/** The platform in the overworld's sky, well away from the arena: x 8400..8495, z 8400..8495, at y 150. */
const P = { x0: 8400, x1: 8495, y: 150, z0: 8400, z1: 8495 };
/** The channel: z 8460..8471, the whole width. */
const CHANNEL = { z0: 8460, z1: 8471 };

async function clear(): Promise<void> {
  for (let z = P.z0; z <= P.z1; z += 32) await arena.cmd(`fill ${P.x0 - 1} ${P.y - 3} ${z} ${P.x1 + 1} ${P.y + 3} ${Math.min(P.z1, z + 31)} minecraft:air`);
  await arena.cmd(`forceload remove ${P.x0} ${P.z0} ${P.x1} ${P.z1}`);
}

test("the bridge weighed while the bot is in the air: the event loop let run, no kick, across", async () => {
  await arena.reset();
  await arena.cmd(`forceload add ${P.x0} ${P.z0} ${P.x1} ${P.z1}`);
  await sleep(3000);
  await clear();
  await arena.cmd(`forceload add ${P.x0} ${P.z0} ${P.x1} ${P.z1}`);
  // The floor, one block thick over the void; the channel's lava a block under the floor's level, in
  // a trough of netherrack (its floor, its walls under the shores and at both ends) so none flows.
  await arena.cmd(`fill ${P.x0} ${P.y - 1} ${P.z0} ${P.x1} ${P.y - 1} ${CHANNEL.z0 - 1} minecraft:netherrack`);
  await arena.cmd(`fill ${P.x0} ${P.y - 1} ${CHANNEL.z1 + 1} ${P.x1} ${P.y - 1} ${P.z1} minecraft:netherrack`);
  await arena.cmd(`fill ${P.x0 - 1} ${P.y - 3} ${CHANNEL.z0 - 1} ${P.x1 + 1} ${P.y - 2} ${CHANNEL.z1 + 1} minecraft:netherrack`);
  await arena.cmd(`fill ${P.x0} ${P.y - 2} ${CHANNEL.z0} ${P.x1} ${P.y - 2} ${CHANNEL.z1} minecraft:lava`);
  const bot = arena.bot;
  const shore = { x: 8448, z: CHANNEL.z0 - 1 };
  await arena.cmd(`tp {bot} ${shore.x + 0.5} ${P.y} ${shore.z + 0.5} 0 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - shore.z - 0.5) < 0.2 && bot.blockAt(bot.entity.position.offset(0, -1, 2))?.name === "air", "on the shore, the channel at the client", 15000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(bot, "cobblestone") === 64, "the blocks", 10000);
  forgetLavaBridgePause(bot);
  await sleep(1500);
  // The event loop's longest hold, sampled every 50 ms.
  let worst = 0;
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    worst = Math.max(worst, now - last - 50);
    last = now;
  }, 50);
  const events = lavaBridgeEvents(bot).length;
  // In the air: a jump, then the goTo while the feet are off the ground.
  bot.setControlState("jump", true);
  await eventually(() => !bot.entity.onGround, "in the air", 2000);
  bot.setControlState("jump", false);
  const t0 = Date.now();
  const outcome = await goTo(arena.body.context(), { x: shore.x, y: P.y, z: CHANNEL.z1 + 4 }, { range: 1, timeoutMs: 90000 }).then(
    () => "across",
    (e: unknown) => `error ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`
  );
  clearInterval(timer);
  const notes = lavaBridgeEvents(bot).slice(events);
  console.log(`WEIGH: ${outcome} in ${((Date.now() - t0) / 1000).toFixed(1)} s; the loop held ${worst} ms at most; kicked ${kicked ?? "no"}; ${notes.join(" | ")}`);
  assert.equal(kicked, null, `kicked: ${kicked}`);
  assert.ok(notes.some((n) => /searched \d+ ms/.test(n)), `the bridge weighed: ${notes.join(" | ")}`);
  assert.ok(worst < 500, `the event loop held ${worst} ms`);
  assert.ok(bot.entity.position.z > CHANNEL.z1, `across: ${bot.entity.position}`);
});
