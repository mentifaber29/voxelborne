// The End's hit trace (4p): a cloud at the bot's burst, left before or after its first harm; a
// lingering cloud walked into later, with its age then, the time in it and the hurts in it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "./hits";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function fakeBot(): Bot {
  const bot = Object.assign(new EventEmitter(), { _client: new EventEmitter(), entity: { id: 1, position: new Vec3(0.5, 64, 0.5) }, entities: {} as Record<number, Entity>, health: 20 });
  return bot as unknown as Bot;
}

function cloudAt(bot: Bot, id: number, at: Vec3, radius?: number): Entity {
  const e = { id, name: "area_effect_cloud", position: at, metadata: radius === undefined ? [] : Object.assign([], { 8: radius }) } as unknown as Entity;
  bot.entities[id] = e;
  bot.emit("entitySpawn", e);
  return e;
}

test("a cloud at the burst by the bot: left before its first harm; a lingering one walked into: its age, the time in it, its hurts", async () => {
  const bot = fakeBot();
  const lines: Array<{ type: string; data?: Record<string, unknown> }> = [];
  watchHits(bot, (type, data) => lines.push({ type, data }));
  try {
    // At the bot: left 3.5 across within 200 ms, no hurt.
    cloudAt(bot, 10, new Vec3(0.5, 64, 0.5));
    await sleep(150);
    bot.entity.position = new Vec3(4.5, 64, 0.5);
    await sleep(150);
    const left = lines.find((l) => l.type === "cloud_left");
    assert.ok(left, JSON.stringify(lines));
    assert.equal(left.data?.beforeFirstHarm, true);
    // A cloud of radius 5 (a sitting dragon's breath, its radius sent at once) 20 off: walked into
    // later, a hurt by it, then out.
    cloudAt(bot, 20, new Vec3(30.5, 64, 0.5), 5);
    // Over a second old: lingering (one entered sooner came over the bot, below).
    await sleep(1100);
    assert.equal(lines.filter((l) => l.type === "cloud_walked_in").length, 0, "not in it yet");
    bot.entity.position = new Vec3(27.5, 64, 0.5);
    await sleep(150);
    // The server's damage event: the direct source's id is the cloud's and 1.
    (bot as unknown as { _client: EventEmitter })._client.emit("damage_event", { entityId: 1, sourceTypeId: 23, sourceCauseId: 0, sourceDirectId: 21 });
    await sleep(100);
    bot.entity.position = new Vec3(24.5, 64, 0.5);
    await sleep(150);
    const walked = lines.find((l) => l.type === "cloud_walked_in");
    assert.ok(walked, JSON.stringify(lines.map((l) => l.type)));
    assert.equal(walked.data?.hurts, 1);
    assert.equal(walked.data?.radius, 5);
    assert.ok((walked.data?.ageAtEntryMs as number) >= 1000 && (walked.data?.inMs as number) >= 200, JSON.stringify(walked.data));
    // The first cloud left before is not walked into again by standing out of it.
    assert.equal(lines.filter((l) => l.type === "cloud_walked_in").length, 1);
    // A sitting dragon's breath coming over the bot, its middle 4.5 off (radius 5): one at the bot,
    // not a walk into one.
    bot.entity.position = new Vec3(60.5, 64, 0.5);
    cloudAt(bot, 30, new Vec3(65, 64, 0.5), 5);
    await sleep(150);
    bot.entity.position = new Vec3(54.5, 64, 0.5);
    await sleep(150);
    const came = lines.filter((l) => l.type === "cloud_left" && l.data?.id === 30);
    assert.equal(came.length, 1, JSON.stringify(lines.map((l) => [l.type, l.data?.id])));
    assert.equal(came[0].data?.beforeFirstHarm, true);
    assert.equal(lines.filter((l) => l.type === "cloud_walked_in").length, 1);
  } finally {
    stopHits(bot);
  }
});

test("the trace stops with its bot's end, and its timer holds no process up (5n: setup.itest's new bot after a Nether start)", () => {
  const bot = fakeBot();
  const timersBefore = process.getActiveResourcesInfo().filter((k) => k === "Timeout").length;
  watchHits(bot, () => undefined);
  assert.equal(bot.listenerCount("entitySpawn"), 2);
  // Unref'd: not among the resources that keep the process alive.
  assert.equal(process.getActiveResourcesInfo().filter((k) => k === "Timeout").length, timersBefore);
  bot.emit("end", "quit");
  assert.equal(bot.listenerCount("entitySpawn"), 0, "its listeners gone with the bot");
  assert.equal((bot as unknown as EventEmitter).listenerCount("end"), 0);
  assert.equal(((bot as unknown as { _client: EventEmitter })._client).listenerCount("damage_event"), 0);
  // A later stop of the same bot does nothing more.
  stopHits(bot);
});
