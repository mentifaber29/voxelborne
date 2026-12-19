// ct8: the guard of a finished build puts back what its own bot dug through, and nothing a build
// of another agent took. The town's run of 2026-12-01: a lane's gravel at (361, 66, -1048), dug by
// another builder's package of a main street, set again by the lane's builder four times.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { blockDataFor } from "./blockData";
import { blockState } from "./blockState";
import { BuiltGuard, OWN_DIG_REACH } from "./passThrough";
import { structureFrom } from "./schematic";

const data = blockDataFor();

function standIn(at: Vec3) {
  const world = new Map<string, string>();
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    username: "Marie",
    game: { dimension: "overworld" },
    entity: { position: at },
    blockAt: (p: Vec3) => ({ name: world.get(`${p.x},${p.y},${p.z}`) ?? "air", position: p })
  });
  const dig = (x: number, y: number, z: number, was: string): void => {
    world.set(`${x},${y},${z}`, "air");
    emitter.emit("blockUpdate", { name: was }, { name: "air", position: new Vec3(x, y, z) });
  };
  return { bot: bot as unknown as Bot, world, dig, tick: () => emitter.emit("physicsTick") };
}

function guardOf(bot: Bot) {
  const sent: string[] = [];
  const events: Array<Record<string, unknown>> = [];
  const guard = new BuiltGuard(bot, data, async (c) => (sent.push(c), c.startsWith("clear") ? "Removed 1 item(s)" : "Changed the block"), (e) => events.push(e));
  return { guard, sent, events };
}

const lane = structureFrom({ x: 1, y: 1, z: 1 }, data.dataVersion, () => blockState("gravel"));
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

test("a built block that another agent's build takes, far from the bot, stays as they left it", async () => {
  // Marie at (321, 70, -1042), the lane's cell forty blocks east of her.
  const { bot, world, dig, tick } = standIn(new Vec3(321.5, 70, -1041.5));
  const { guard, sent, events } = guardOf(bot);
  guard.add(lane, { x: 361, y: 66, z: -1048 });
  world.set("361,66,-1048", "gravel");

  dig(361, 66, -1048, "gravel");
  tick();
  await settle();

  assert.deepEqual(sent, [], "no command: the cell is the other build's now");
  assert.equal(world.get("361,66,-1048"), "air");
  assert.deepEqual(events.map((e) => e.type), ["built_taken_afar"]);
  assert.equal(guard.size, 0, "and no longer the guard's");
});

test("a built block the bot itself dug through is still put back behind it", async () => {
  const { bot, world, dig, tick } = standIn(new Vec3(360.5, 66, -1047.5));
  const { guard, sent, events } = guardOf(bot);
  guard.add(lane, { x: 361, y: 66, z: -1048 });
  world.set("361,66,-1048", "gravel");
  assert.ok(bot.entity.position.offset(0, 1.62, 0).distanceTo(new Vec3(361.5, 66.5, -1047.5)) < OWN_DIG_REACH);

  dig(361, 66, -1048, "gravel");
  // Through the cell, then on and out of it.
  bot.entity.position = new Vec3(361.5, 66, -1047.5);
  tick();
  bot.entity.position = new Vec3(363.5, 66, -1047.5);
  tick();
  await settle();

  assert.deepEqual(events.map((e) => e.type), ["built_dug_through", "built_restored"]);
  assert.ok(sent.some((c) => c.includes("setblock") && c.includes("361 66 -1048") && c.includes("gravel")), sent.join(" | "));
});
