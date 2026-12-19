// A chase stops at a rim (5k): an enderman across a 30-deep drop onto lava, the bot attacking it
// from the platform's far side. It runs at it, stops at the rim, and does not fall. Batch 5's r2
// run b sprinted off a ledge at y 102 in such a chase, 71 blocks into the lava sea.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { attack } from "./combat";
import { recordFalls, type FallRecord } from "./fallLog";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const falls: FallRecord[] = [];

before(async () => {
  arena = await openArena("RimGuardBot");
  recordFalls(arena.bot, (fall) => falls.push(fall));
});

after(async () => {
  await clear().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The site: 40 west of the arena, 40 up, in the open air. */
const site = () => ({ x: arena.origin.x - 40, y: arena.origin.y + 40, z: arena.origin.z });
const DROP = 30;

async function clear(): Promise<void> {
  const s = site();
  await h.fill({ x: s.x - 8, y: s.y - DROP - 2, z: s.z - 5 }, { x: s.x + 10, y: s.y + 4, z: s.z + 5 }, "air");
}

test("attacking an enderman across a 30-deep drop onto lava: the chase stops at the rim, no fall", async (t) => {
  const s = site();
  await h.run(`forceload add ${s.x - 8} ${s.z - 5} ${s.x + 10} ${s.z + 5}`);
  await clear();
  // The platform, its east rim at s.x; the lava lake 30 below; the enderman on one block 4 out.
  await h.fill({ x: s.x - 6, y: s.y - 1, z: s.z - 3 }, { x: s.x, y: s.y - 1, z: s.z + 3 }, "stone");
  await h.fill({ x: s.x - 8, y: s.y - DROP - 2, z: s.z - 5 }, { x: s.x + 10, y: s.y - DROP - 2, z: s.z + 5 }, "stone");
  await h.fill({ x: s.x - 7, y: s.y - DROP - 1, z: s.z - 4 }, { x: s.x + 9, y: s.y - DROP - 1, z: s.z + 4 }, "lava");
  await h.fill({ x: s.x + 4, y: s.y - 1, z: s.z }, { x: s.x + 4, y: s.y - 1, z: s.z }, "stone");
  await eventually(() => h.nameAt({ x: s.x, y: s.y - 1, z: s.z }) === "stone" && h.nameAt({ x: s.x + 3, y: s.y - DROP - 1, z: s.z }) === "lava", "the site at the client", 20000);
  await arena.cmd(`kill @e[type=!minecraft:player,x=${s.x - 8},y=${s.y - DROP - 2},z=${s.z - 5},dx=18,dy=${DROP + 6},dz=10]`);
  await arena.cmd(`summon minecraft:enderman ${s.x + 4.5} ${s.y} ${s.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
  await h.give("iron_sword");
  await arena.cmd(`tp {bot} ${s.x - 4 + 0.5} ${s.y} ${s.z + 0.5} -90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (s.x - 3.5)) < 0.5 && arena.bot.entity.onGround, "on the platform", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
  await sleep(1000);
  falls.length = 0;
  let holds = 0;
  const onHold = (): void => {
    holds++;
  };
  arena.bot.on("rim_hold" as never, onHold as never);
  const outcome = await attack(arena.body.context(), { name: "enderman", maxDistance: 16 }, { timeoutMs: 15000, heal: false }).then(
    (r) => `ended ${JSON.stringify(r)}`,
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  arena.bot.removeListener("rim_hold" as never, onHold as never);
  const x = arena.bot.entity.position.x - s.x;
  t.diagnostic(`${outcome}; at x ${x.toFixed(2)} from the rim; held at the rim ${holds} ticks; falls ${falls.map((f) => `${f.blocks} into ${f.landedIn}`).join(", ") || "none"}`);
  await arena.cmd(`kill @e[type=minecraft:enderman,x=${s.x - 8},y=${s.y - DROP - 2},z=${s.z - 5},dx=18,dy=${DROP + 6},dz=10]`);
  await h.run(`forceload remove ${s.x - 8} ${s.z - 5} ${s.x + 10} ${s.z + 5}`);
  assert.deepEqual(falls.filter((f) => f.blocks >= 4).map((f) => `${f.blocks} into ${f.landedIn}`), [], "no fall");
  assert.ok(x <= 0.9, `on the platform: x ${x.toFixed(2)} from the rim`);
});
