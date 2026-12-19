// Round 11f (docs/phases/11f.md), without a server: which way mc.smashCrystal takes from where the bot is, and when
// mc.shoot hands a crystal to it (no bow or no arrow carried).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { crystalSite } from "./crystalCover";
import { buildBlocksCarried, canShoot, planSmash, waterForClimb } from "./crystalHand";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => Block | null };
const put = (w: SyncWorld, p: Vec3, name: string): void => w.setBlockStateId(p, BlockFor.fromProperties(name, {}, 0).stateId);

/** A pillar of `radius` (top surface 80) on end stone (top 60), the bot with its feet at `feet`. */
function botBy(radius: number, feet: Vec3, items: Array<[string, number]> = []): { bot: Bot; center: Vec3 } {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) for (const y of [58, 59]) put(w, new Vec3(x, y, z), "end_stone");
  for (let y = 60; y < 80; y++) for (let x = -radius; x <= radius; x++) for (let z = -radius; z <= radius; z++) if (x * x + z * z <= radius * radius + 1) put(w, new Vec3(x, y, z), "obsidian");
  put(w, new Vec3(0, 80, 0), "bedrock");
  const slots: unknown[] = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
  const bot = { world: w, blockAt: (p: Vec3) => w.getBlock(p), entity: { position: feet.offset(0.5, 0, 0.5) }, inventory: { slots } } as unknown as Bot;
  return { bot, center: new Vec3(0.5, 81, 0.5) };
}

test("11f: the way from where the bot is: beside a narrow pillar (radius 2, 3) from the ground; on a wide one (4, 5) over a cover on its top; on the top of one with room, the cover there", () => {
  for (const [radius, way] of [[2, "beside"], [3, "beside"], [4, "cover"], [5, "cover"]] as const) {
    const { bot, center } = botBy(radius, new Vec3(12, 60, 3));
    const plan = planSmash(bot, crystalSite((p) => bot.blockAt(p), center)!);
    assert.ok("way" in plan, `radius ${radius}`);
    assert.equal(plan.way.kind, way, `radius ${radius}`);
  }
  // Standing on the top of a radius 3 pillar (the model climbed it): the cover there, not down and up again.
  const top = botBy(3, new Vec3(-1, 80, 1));
  const plan = planSmash(top.bot, crystalSite((p) => top.bot.blockAt(p), top.center)!);
  assert.ok("way" in plan && plan.way.kind === "cover");
  // The cover stand nearest the bot: from the east, the east one.
  const east = botBy(4, new Vec3(12, 60, 0));
  const e = planSmash(east.bot, crystalSite((p) => east.bot.blockAt(p), east.center)!);
  assert.ok("way" in e && e.way.kind === "cover");
  assert.deepEqual(e.way.feet, new Vec3(3, 80, 0));
  assert.deepEqual(e.way.cover, [new Vec3(2, 80, 0), new Vec3(2, 81, 0)]);
  // A tower begun beside the pillar: on in its column.
  const begun = botBy(2, new Vec3(-3, 70, 0));
  const b = planSmash(begun.bot, crystalSite((p) => begun.bot.blockAt(p), begun.center)!);
  assert.ok("way" in b && b.way.kind === "beside");
});

test("11f: mc.shoot hands a crystal to the hand program when no bow or no arrow is carried; the blocks counted are the pillar's", () => {
  const inv = (items: Array<[string, number]>): Bot => botBy(2, new Vec3(12, 60, 0), items).bot;
  assert.equal(canShoot(inv([["bow", 1], ["arrow", 4]])), true);
  assert.equal(canShoot(inv([["bow", 1]])), false, "no arrow: by hand");
  assert.equal(canShoot(inv([["arrow", 8]])), false, "no bow: by hand");
  assert.equal(buildBlocksCarried(inv([["cobblestone", 64], ["end_stone", 20], ["obsidian", 5], ["bow", 1]])), 84);
});

test("11f: no climb over a fall that hurts without a full water bucket; an empty one filled first at the clutch's water left (the final island run's death)", () => {
  const water = new Vec3(-29, 64, -27);
  assert.equal(waterForClimb(20, { water: 1, empty: 0 }, null), "ok");
  assert.equal(waterForClimb(3, { water: 0, empty: 0 }, null), "ok", "three up: no fall that hurts");
  assert.deepEqual(waterForClimb(20, { water: 0, empty: 1 }, water), { fill: water });
  const none = waterForClimb(20, { water: 0, empty: 1 }, null);
  assert.ok(typeof none === "object" && "why" in none && /no water of the clutch's known/.test(none.why));
  const noBucket = waterForClimb(20, { water: 0, empty: 0 }, water);
  assert.ok(typeof noBucket === "object" && "why" in noBucket && /no bucket carried/.test(noBucket.why));
});
