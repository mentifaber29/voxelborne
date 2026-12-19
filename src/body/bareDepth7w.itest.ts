// Round 7w on the server: the death of z1y-s8 (2026-11-22, 16.97 min, "shot by Skeleton" at y -31; docs/phases/7w.md).
//  1. "catch": an iron ore on a wall over a shaft 6 deep beside the bot's ledge (its drop falls past the ledge to the
//     shaft's floor), cobblestone carried: on the line the drop is lost (z1y-s8's four ores at 14.49 to 14.89 over a
//     cave, "collected {}"); now a block goes under the ore first and the drop is collected.
//  2. "left": the same with no block to catch it with, the shaft two wide (so that a drop drifting west falls into it
//     too: from a one-wide shaft about a third of them drift onto the ledge and are picked up): the result says where
//     the drop lies (dropsLeft); and, the owner's word of 2026-11-22 (a lost drop is not worth much), the body does not
//     fetch it down the stair (5 below the feet: beyond the short walk). On the line nothing is said.
//  3. "depth": bare with no iron, mc.digDown(-6) from y 10 stops at y 0 and says why, from y 0 it is refused, and
//     { deep: true } digs on (z1y-s8's digDown(-30) from y 16 at 12.58; on the line it digs to -6).
// SEVEN_W names some of them (a comma list) to run only those. Natural spawning off (spawn_mobs false, set back after).
// The file runs on the line as well: the line's results are the "before". (Its "walk" case, the walk back into a group
// fled from, went with that lock: the owner, 2026-11-22, docs/phases/7w.md.)
// Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.SEVEN_W ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The column of "depth". */
const D = { x: 10600, y: 0, z: 10400 };

before(async () => {
  arena = await openArena("BareDepthBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`forceload remove ${D.x - 4} ${D.z - 4} ${D.x + 28} ${D.z + 4}`).catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
});

async function fresh(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await arena.reset();
}

/**
 * The shaft in the arena: stone to y 4 (the bot's ledge, its feet at 5), a shaft one wide at x 3 (z -1 to 1) down
 * to the arena's floor (6 below the ore), a wall from x 3 to 6 over the ledge's level with the iron ore at (3, 6, 0)
 * hanging over the shaft, and a stair from the ledge at (3, 5, 7) down into the shaft's foot at (3, 0, 2). `wide`: the
 * shaft at x 2 and 3, so that the ledge's edge is not under the ore's open side.
 */
async function shaft(wide = false): Promise<void> {
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 4, 12), "stone");
  await h.fill(arena.at(wide ? 2 : 3, 0, -1), arena.at(3, 4, 1), "air");
  await h.fill(arena.at(4, 5, -2), arena.at(6, 8, 2), "stone");
  await h.fill(arena.at(3, 6, -2), arena.at(3, 8, 2), "stone");
  for (let i = 1; i <= 5; i++) await h.fill(arena.at(3, 5 - i, 7 - i), arena.at(3, 7 - i, 7 - i), "air");
  await h.setBlock(arena.at(3, 6, 0), "iron_ore");
  await ow(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y + 5} ${arena.origin.z + 0.5} -90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.y - (arena.origin.y + 5)) < 0.1 && arena.bot.entity.onGround && h.nameAt(arena.at(3, 0, 0)) === "air" && h.nameAt(arena.at(3, 4, 6)) === "air", "the shaft at the client", 8000);
  await sleep(500);
}

interface MineOut {
  collected: Record<string, number>;
  missedDrops?: number;
  dropsLeft?: Array<{ item: string; count: number; at: Vec3Like; fell: number }>;
  dropsNote?: string;
  caughtDrops?: number;
}

describe("7w: the missed drops (z1y-s8, 14.49 to 14.89 min)", () => {
  test("an iron ore over a shaft 6 deep beside the ledge, cobblestone carried: its drop is caught and collected, not lost down the shaft", { skip: !want("catch") }, async (t) => {
    await fresh();
    await shaft();
    await h.give("stone_pickaxe");
    await h.give("cobblestone", 16);
    const api = arena.body.api();
    const cobbleBefore = inventoryCount(arena.bot, "cobblestone");
    const r = (await api.mine(arena.at(3, 6, 0))) as unknown as MineOut;
    await sleep(1500);
    console.log(`CATCH cobblestone ${cobbleBefore} before, ${inventoryCount(arena.bot, "cobblestone")} after`);
    const lying = Object.values(arena.bot.entities).filter((e) => e.name === "item").map((e) => `(${(e.position.x - arena.origin.x).toFixed(1)}, ${(e.position.y - arena.origin.y).toFixed(1)}, ${(e.position.z - arena.origin.z).toFixed(1)})`);
    t.diagnostic(`CATCH result ${JSON.stringify(r)}; raw_iron carried ${inventoryCount(arena.bot, "raw_iron")}; under the ore ${h.nameAt(arena.at(3, 5, 0))}; items lying ${lying.join(" ")}`);
    console.log(`CATCH result ${JSON.stringify(r)}; under the ore ${h.nameAt(arena.at(3, 5, 0))}; items lying ${lying.join(" ")}`);
    assert.ok(inventoryCount(arena.bot, "raw_iron") >= 1, `the raw iron collected (lying: ${lying.join(" ") || "none"})`);
    assert.equal(r.caughtDrops, 1, "a block set under the ore first");
  });

  test("no block to catch it with: the result says where the drop lies, and the body does not go down the stair for it (the owner's word of 2026-11-22)", { skip: !want("left") }, async (t) => {
    await fresh();
    await shaft(true);
    await h.give("stone_pickaxe");
    const api = arena.body.api();
    // Every block the body digs during the call, for the record (what it brought is `collected`), and each goal the pathfinder is set.
    const dug: string[] = [];
    const onDug = (b: { name: string; position: Vec3 }): void => {
      dug.push(`${b.name}@(${b.position.x - arena.origin.x},${b.position.y - arena.origin.y},${b.position.z - arena.origin.z})`);
    };
    const goalsSet: string[] = [];
    const t0 = Date.now();
    const onGoal = (g: unknown): void => {
      const o = g as Record<string, unknown> | null;
      goalsSet.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${o ? `${o.constructor?.name} ${JSON.stringify(o).slice(0, 120)}` : "none"}`);
    };
    arena.bot.on("diggingCompleted", onDug);
    arena.bot.on("goal_updated" as never, onGoal as never);
    let r: MineOut;
    try {
      r = (await api.mine(arena.at(3, 6, 0))) as unknown as MineOut;
    } finally {
      arena.bot.removeListener("diggingCompleted", onDug);
      arena.bot.removeListener("goal_updated" as never, onGoal as never);
    }
    console.log(`LEFT dug ${dug.join(" ") || "nothing"}; goals ${goalsSet.join(" | ") || "none"}; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    t.diagnostic(`LEFT result ${JSON.stringify(r)}`);
    console.log(`LEFT result ${JSON.stringify(r)}`);
    assert.equal(r.collected.raw_iron ?? 0, 0, "it fell");
    assert.ok(r.dropsLeft && r.dropsLeft.length === 1, "the result says the drop left");
    const at = r.dropsLeft[0].at;
    assert.equal(r.dropsLeft[0].item, "raw_iron");
    assert.ok(at.x >= arena.origin.x + 2 && at.x <= arena.origin.x + 3 && at.y === arena.origin.y && Math.abs(at.z - arena.origin.z) <= 1, `at the shaft's foot: ${JSON.stringify(at)}`);
    assert.match(r.dropsNote ?? "", /fell 6 blocks/);
    assert.equal(r.collected.cobblestone ?? 0, 0, "nothing dug down toward it");
    // The reflexes on for 15 s, nothing about: no gather down the stair (about 18 blocks of way, 5 down) for it.
    const started: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      started.push(`${data.name}: ${data.why}`);
    };
    arena.bot.on("reaction_start" as never, onStart as never);
    try {
      arena.body.reflexes.start();
      await sleep(15000);
    } finally {
      arena.bot.removeListener("reaction_start" as never, onStart as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    console.log(`LEFT reactions ${started.join(" | ") || "none"}; raw_iron carried ${inventoryCount(arena.bot, "raw_iron")}; feet y ${(arena.bot.entity.position.y - arena.origin.y).toFixed(1)}`);
    assert.ok(!started.some((s) => s.startsWith("gather")), `no gather for it: ${started.join(" | ")}`);
    assert.equal(inventoryCount(arena.bot, "raw_iron"), 0, "left where it lies");
    assert.ok(arena.bot.entity.position.y >= arena.origin.y + 4.5, "the bot stayed on the ledge");
  });
});

describe("7w: depth while bare (z1y-s8, 12.58 min)", () => {
  test("bare with no iron: digDown(-6) from y 10 stops at y 0 and says why; from y 0 it is refused; deep: true digs on", { skip: !want("depth") }, async (t) => {
    await fresh();
    const bot = arena.bot;
    await ow("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${D.x + 0.5} ${D.y + 70} ${D.z + 0.5}`);
    await eventually(() => Math.hypot(bot.entity.position.x - (D.x + 0.5), bot.entity.position.z - (D.z + 0.5)) < 1 && !!bot.blockAt(new Vec3(D.x + 26, D.y, D.z)), "the bot over the column, its chunks in", 30000);
    await ow(`forceload add ${D.x - 4} ${D.z - 4} ${D.x + 28} ${D.z + 4}`);
    for (let attempt = 0; ; attempt++) {
      const out = await ow(`fill ${D.x - 3} ${D.y - 12} ${D.z - 3} ${D.x + 26} ${D.y + 13} ${D.z + 3} minecraft:stone`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 40) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
    await ow(`fill ${D.x} ${D.y + 10} ${D.z} ${D.x} ${D.y + 12} ${D.z} minecraft:air`);
    await ow("effect clear {bot} minecraft:slow_falling");
    await ow(`tp {bot} ${D.x + 0.5} ${D.y + 10} ${D.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.y - (D.y + 10)) < 0.1 && bot.entity.onGround, "the bot in the column at y 10", 10000);
    await h.give("stone_pickaxe", 2);
    await h.give("stone_sword");
    await h.give("cobblestone", 32);
    const api = arena.body.api();
    const first = await api.digDown(D.y - 6, { direction: "east" });
    console.log(`DEPTH first: ${JSON.stringify(first)}`);
    t.diagnostic(`first: ${JSON.stringify(first)}`);
    const second = await (api.digDown as (y: number, o: Record<string, unknown>) => Promise<unknown>)(D.y - 6, { direction: "east" }).then(
      (r) => `dug: ${JSON.stringify(r)}`,
      (e: unknown) => (e instanceof ActionError ? `${e.code}: ${e.message}` : String(e))
    );
    console.log(`DEPTH second: ${second}`);
    assert.equal(first.reached, false, "not to -6");
    assert.equal(Math.floor(bot.entity.position.y + 0.05) <= D.y + 0 && Math.floor(bot.entity.position.y + 0.05) >= D.y - 1, true, `kept at y 0 (y ${bot.entity.position.y.toFixed(1)})`);
    assert.match(first.stoppedBecause ?? "", /^kept at y 0: no iron carried and no armour/);
    assert.match(second, /^missing_kit: digDown to y -6 refused/);
    const deep = await (api.digDown as (y: number, o: Record<string, unknown>) => Promise<{ reached: boolean }>)(D.y - 6, { direction: "east", deep: true });
    console.log(`DEPTH deep: ${JSON.stringify(deep)}`);
    assert.equal(deep.reached, true, "deep: true digs on");
  });
});
