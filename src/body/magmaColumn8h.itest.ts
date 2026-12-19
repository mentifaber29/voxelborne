// Server tests of round 8h: the drowning of z2f-s2 (2026-11-22, 46.19 min, server 2, the line 8a963dc). The place is
// the fixture 8h-z2f-cavern, read from server 2's region file r.20.19.mca after the run (saved 2 s after the death;
// regionSite.ts) and laid in place again. A flooded cavern (x 10638 to 10662, y 12 to 24, z 9762 to 9784) under a
// ceiling, its only air near the bot a small pocket in the ceiling at y 23 (x 10649 to 10654, z 9774 to 9778) over the
// open column of water at (10650, 9777); a bubble column over magma, two cells wide, from y -2 to 17 at (10645, 9775)
// and (10646, 9774), that pulls down; and a dry cave south-east behind one block of stone from the water at y 18.
// The drills:
//   - spot: the bot where the air reflex of 45.92 min took it over, (10655.3, 23.2, 9769.5) at the top of the
//     cavern's north-east water under the ceiling, the run's inventory (no door, 5 planks, a crafting table), held
//     there until the air is the run's 6 of 20, the trail's last air in the pocket at (10650.5, 21.5, 9777.5) where
//     the run's bot had breathed 12 s before; the reflexes on and no program;
//   - spot-cold: the same with no air on the trail;
//   - column: the bot in the bubble column over magma where the model's goTo of 45.59 took it, (10645.5, 14,
//     9775.5), the air full; the reflexes on and no program;
//   - pull: the bot in the same column with jump held and no reflex for 3 s, the reflexes off (how hard it pulls);
//   - goto-down: the model's program of 45.71 from the pocket (air 20): its goTo to the dry nook at (10655, 5, 9769)
//     deep in the water, then the two others;
//   - goto-column: the model's program of 45.53 from the pocket: its goTo into the bubble column at (10645, 14, 9775).
// MAGMA8H_REPS (default 2) sets the reps, MAGMA8H a comma list of the drills (all by default), MAGMA8H_LOG a directory
// for the per-tick samples (none by default).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { DROWN_TYPE_ID } from "./airHurts";
import { airTrailOf, noteAir } from "./airPocket";
import { eyesInWater, pullOnBody } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.MAGMA8H_REPS ?? 2);
const ONLY = (process.env.MAGMA8H ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.MAGMA8H_LOG ?? "";
const SITE = "8h-z2f-cavern";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Magma8h");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("difficulty easy").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
/** The run's inventory at 45.92 min (the last air reaction's start; the armour worn, the shield in the off hand, below). */
const RUN_KIT: Kit = [
  ["cobblestone", 64], ["cobblestone", 59], ["cobbled_deepslate", 64], ["cobbled_deepslate", 8], ["clay_ball", 36], ["gravel", 17], ["raw_iron", 14], ["diorite", 11], ["raw_copper", 11], ["andesite", 7],
  ["cooked_mutton", 6], ["cooked_porkchop", 6], ["oak_planks", 5], ["cooked_beef", 4], ["white_wool", 4], ["stick", 3], ["arrow", 2], ["bone", 2], ["flint", 2], ["leather", 2],
  ["magma_block", 2], ["stone_pickaxe", 1], ["crafting_table", 1], ["diamond", 1], ["furnace", 1], ["granite", 1], ["iron_ingot", 1], ["iron_pickaxe", 1], ["rotten_flesh", 1], ["smoker", 1], ["stone_sword", 1]
];

async function kit(items: Kit): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..32]").catch(() => undefined);
  await cmd("clear {bot}");
  try {
    await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  } catch {
    await cmd("execute at {bot} run kill @e[type=item,distance=..32]").catch(() => undefined);
    await cmd("clear {bot}");
    await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  }
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item]) => inventoryCount(bot, item) >= Math.min(64, items.filter(([i]) => i === item).reduce((s, [, k]) => s + k, 0))), "the kit", 8000);
  await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const held = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** The last air reaction's start (45.92 min): the top of the north-east water, under the ceiling at y 25. */
const SPOT = { x: 10655.3, y: 23.2, z: 9769.5 };
/** The pocket in the ceiling where the run's bot breathed last (45.71 min): floating, the eyes in the air at y 23. */
const POCKET = { x: 10650.5, y: 21.5, z: 9777.5 };
/** In the bubble column over magma, where the model's goTo of 45.59 took the bot. */
const COLUMN = { x: 10645.5, y: 14, z: 9775.5 };
/** The dry cave south-east, its floor at y 15 or so: the bot waits there while the place is laid. */
const DRY = { x: 10660.5, y: 17, z: 9780.5 };

const MOBS = ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "cave_spider", "squid", "glow_squid", "axolotl", "bat", "enderman", "witch"];

async function clearMobs(): Promise<void> {
  for (const type of MOBS) await ow(`kill @e[type=${type},x=${DRY.x},y=${DRY.y},z=${DRY.z},distance=..56]`).catch(() => undefined);
}

async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${DRY.x} ${DRY.y} ${DRY.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - DRY.x, bot.entity.position.z - DRY.z) < 1 && !!bot.blockAt(new Vec3(POCKET.x, POCKET.y, POCKET.z)) && !!bot.blockAt(new Vec3(SPOT.x, SPOT.y, SPOT.z)), "the bot at the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, site);
  await ow(`tp {bot} ${DRY.x} ${DRY.y} ${DRY.z}`);
  await clearMobs();
  await cmd("time set 7800");
  await sleep(1500);
}

interface Watched {
  alive: boolean;
  lowest: number;
  drownHurts: number;
  hurts: Record<string, number>;
  /** The air's highest once it had been down to 10 or less (-1: it never was). */
  bestAir: number;
  /** Seconds with the box in a bubble column that pulls down, and the lowest feet's height. */
  pulledS: number;
  lowestY: number;
  lines: string[];
  at: Vec3;
  program: string;
}

/** The reflexes on and `program` run (if any), `ms` long or until a death: what happened. Samples every 100 ms to MAGMA8H_LOG. */
async function watch(label: string, ms: number, program?: string, reflexes = true): Promise<Watched> {
  const bot = arena.bot;
  const blockAt = (p: Vec3): ReturnType<typeof bot.blockAt> => bot.blockAt(p);
  let lowest = bot.health;
  let died = false;
  let drownHurts = 0;
  const hurts: Record<string, number> = {};
  const startAir = bot.oxygenLevel ?? 20;
  let low = startAir <= 10;
  let bestAir = low ? startAir : -1;
  let pulledTicks = 0;
  let lowestY = bot.entity.position.y;
  const onDeath = (): void => {
    died = true;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    if (packet.sourceTypeId === DROWN_TYPE_ID) drownHurts++;
    const name = DAMAGE_TYPES[packet.sourceTypeId] ?? String(packet.sourceTypeId);
    hurts[name] = (hurts[name] ?? 0) + 1;
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let outcome = "no program";
  let mobsAt = 0;
  try {
    if (reflexes) arena.body.reflexes.start();
    const run = program
      ? arena.body.runProgram(program, { timeoutMs: ms }).then(
          (r) => {
            outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 400)}` : ""}${r.value !== undefined ? ` -> ${JSON.stringify(r.value).slice(0, 300)}` : ""}${r.logs.length ? `; logs: ${r.logs.join(" / ").slice(0, 1200)}` : ""}`;
          },
          (e: unknown) => {
            outcome = `threw: ${String(e)}`;
          }
        )
      : Promise.resolve();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      const air = bot.oxygenLevel ?? 20;
      if (air <= 10) low = true;
      if (low) bestAir = Math.max(bestAir, air);
      const p = bot.entity.position;
      lowestY = Math.min(lowestY, p.y);
      const pulled = pullOnBody(blockAt, p) === "down";
      if (pulled) pulledTicks++;
      // No mob of the dark cave's (easy): the drill's subject is the water.
      if (Date.now() - mobsAt > 1000) {
        mobsAt = Date.now();
        void ow(`kill @e[type=drowned,x=${p.x},y=${p.y},z=${p.z},distance=..40]`).catch(() => undefined);
      }
      if (LOG_DIR) {
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => ({ forward: "f", back: "b", jump: "j", sneak: "n", sprint: "S" })[k]).join("") || "-";
        const r = (arena.body.reflexes as unknown as { reacting: string | null }).reacting ?? "";
        samples.push(`${((Date.now() - t0) / 1000).toFixed(1)} [${((Date.now() % 100000) / 1000).toFixed(1)}] yaw ${bot.entity.yaw.toFixed(2)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} eyes:${eyesInWater(bot) ? "W" : "air"}${pulled ? " PULLED" : ""} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)} keys:${keys} ${r}`);
      }
      await sleep(100);
    }
    arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 500)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`start air ${startAir}`, `program: ${outcome}`, ...lines, "", ...samples].join("\n"));
  }
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, drownHurts, hurts, bestAir, pulledS: pulledTicks / 10, lowestY: Math.round(lowestY * 10) / 10, lines, at: bot.entity.position.clone(), program: outcome };
}

function report(t: TestContext, rep: number, o: Watched, extra = ""): void {
  const p = o.at;
  const hurts = Object.entries(o.hurts).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, hurts ${hurts}, best air ${o.bestAir}, ${o.pulledS} s pulled down, lowest y ${o.lowestY}, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})${extra}; program ${o.program}; ${o.lines.join(" | ") || "no reflex"}`);
}

/** Held at `at` (a tp every 400 ms, the reflexes off) until the air is `air` of 20 or less. */
async function holdUnder(at: { x: number; y: number; z: number }, air: number): Promise<void> {
  const bot = arena.bot;
  const t0 = Date.now();
  while ((bot.oxygenLevel ?? 20) > air) {
    if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await sleep(400);
  }
}

/** At `at` with the air full (the eyes out of the water there), the trail's last air there. */
async function atPocket(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.8, "the bot at the pocket", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  const t0 = Date.now();
  // Held with the head out (jump in the water) until the air is full.
  bot.setControlState("jump", true);
  try {
    while ((bot.oxygenLevel ?? 20) < 20 && Date.now() - t0 < 10000) {
      if (Date.now() - t0 > 3000 && eyesInWater(bot)) await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
      await sleep(300);
    }
  } finally {
    bot.setControlState("jump", false);
  }
  airTrailOf(bot).length = 0;
  noteAir(airTrailOf(bot), bot.entity.position, Date.now());
}

describe("8h: the flooded cavern with the bubble column over magma (z2f-s2)", () => {
  for (const [name, trail, words] of [
    ["spot", POCKET, ", the trail's last air in the pocket at (10650.5, 21.5, 9777.5)"],
    ["spot-cold", null, ", no air on the trail"]
  ] as Array<[string, { x: number; y: number; z: number } | null, string]>) {
    test(`${name} (z2f-s2, 45.92 min): at the north-east water's top under the ceiling, air 6 of 20, no door, planks 5 and a crafting table${words}`, { skip: !want(name) }, async (t) => {
      const bot = arena.bot;
      const outcomes: Watched[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await layPlace();
        await kit(RUN_KIT);
        await ow(`tp {bot} ${SPOT.x} ${SPOT.y} ${SPOT.z}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(SPOT.x, SPOT.y, SPOT.z)) < 0.8, "the bot at the spot", 10000);
        await cmd("effect clear {bot} minecraft:slow_falling");
        await holdUnder(SPOT, 6);
        airTrailOf(bot).length = 0;
        if (trail) noteAir(airTrailOf(bot), trail, Date.now());
        const o = await watch(`${name}-${rep + 1}`, 40000);
        report(t, rep, o);
        outcomes.push(o);
      }
      // The air 4.3 s off by the swim's plan at 4.5 s of air: a hurt or three at the end are the place's (the line: 12, or dead).
      for (const o of outcomes) {
        assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
        assert.ok(o.bestAir >= 15, `the air back (best ${o.bestAir}): ${o.lines.join(" | ")}`);
        assert.ok(o.drownHurts <= 4, `no long drowning (${o.drownHurts} hurts): ${o.lines.join(" | ")}`);
      }
    });
  }

  test("column (z2f-s2, 45.59 min): in the bubble column over magma, the air full, the reflexes on, no program", { skip: !want("column") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPlace();
      await kit(RUN_KIT);
      await atPocket(POCKET);
      await ow(`tp {bot} ${COLUMN.x} ${COLUMN.y} ${COLUMN.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(COLUMN.x, COLUMN.y, COLUMN.z)) < 0.8, "the bot in the column", 10000);
      const o = await watch(`column-${rep + 1}`, 30000);
      report(t, rep, o);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.drownHurts <= 1, `no drowning (${o.drownHurts} hurts): ${o.lines.join(" | ")}`);
      assert.ok(!o.hurts.hot_floor, `not down on the magma (${o.hurts.hot_floor} hurts): ${o.lines.join(" | ")}`);
      assert.ok(o.pulledS <= 1, `out of the column sideways at once (${o.pulledS} s in it): ${o.lines.join(" | ")}`);
      assert.ok(o.lowestY >= COLUMN.y - 4, `not pulled far down (lowest y ${o.lowestY}): ${o.lines.join(" | ")}`);
    }
  });

  test("pull: in the bubble column over magma with jump held, no reflex, 3 s (the column's pull measured)", { skip: !want("pull") }, async (t) => {
    const bot = arena.bot;
    await fresh();
    await layPlace();
    await kit(RUN_KIT);
    await atPocket(POCKET);
    await ow(`tp {bot} ${COLUMN.x} ${COLUMN.y} ${COLUMN.z}`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(COLUMN.x, COLUMN.y, COLUMN.z)) < 0.8, "the bot in the column", 10000);
    const y0 = bot.entity.position.y;
    bot.setControlState("jump", true);
    const o = await watch("pull-1", 3000, undefined, false);
    report(t, 0, o, `, from y ${y0.toFixed(2)}: ${((o.at.y - y0) / 3).toFixed(2)} b/s with jump held`);
    assert.ok(o.at.y < y0, `pulled down with jump held (${y0.toFixed(2)} to ${o.at.y.toFixed(2)})`);
  });

  /** The model's programs of turns 140 and 139. */
  const GOTO_DOWN = `const targets=[{x:10655,y:5,z:9769},{x:10654,y:4,z:9769},{x:10647,y:5,z:9772}];
for (const t of targets) { try { const r=await mc.goTo(t,{range:1,timeoutMs:18000}); log("reached",t,r); break; } catch(e) { log("failed",t,e.code,e.message); } }
return mc.observe().position;`;
  const GOTO_COLUMN = `try { const r=await mc.goTo({x:10645,y:14,z:9775},{range:1,timeoutMs:30000}); log("to column",r); } catch(e) { log("goTo column failed",e.code,e.message); }
return mc.observe().position;`;
  for (const [name, program, words] of [
    ["goto-down", GOTO_DOWN, "its goTo to the dry nook at (10655, 5, 9769) deep in the water (turn 140)"],
    ["goto-column", GOTO_COLUMN, "its goTo into the bubble column at (10645, 14, 9775) (turn 139)"]
  ] as Array<[string, string, string]>) {
    test(`${name} (z2f-s2): from the pocket with the air full, the model's program: ${words}`, { skip: !want(name) }, async (t) => {
      const outcomes: Watched[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await layPlace();
        await kit(RUN_KIT);
        await atPocket(POCKET);
        const o = await watch(`${name}-${rep + 1}`, 45000, program);
        report(t, rep, o);
        outcomes.push(o);
      }
      for (const o of outcomes) {
        assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
        assert.ok(o.drownHurts <= 1, `no drowning (${o.drownHurts} hurts): ${o.lines.join(" | ")}`);
        // The coordinator's review: 1.5, not 1: a goTo that ends beside the column brushes it (record, Open) and the reflex
        // takes it out in 0.6 to 1.1 s; the line is held 1.9 to 2.1 s, down to y 5.6 to 6.7.
        assert.ok(o.pulledS <= 1.5, `not held in the column (${o.pulledS} s in it): ${o.lines.join(" | ")}`);
        assert.ok(!o.hurts.hot_floor, `not down on the magma: ${o.lines.join(" | ")}`);
      }
    });
  }
});
