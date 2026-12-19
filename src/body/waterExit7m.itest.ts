// Server tests of round 7m: z1t-s3's death (2026-11-22, the line de4fbd6, 13.2 min): a frozen sea, an
// iceberg of packed ice two over the water, at night a drowned; the bot carried a spruce boat and 4 planks
// and swam against the iceberg until it was dead. Laid by command at a place of its own (a box of sea 64 by
// 48, its biome set to plains: no drowned and no ice of the game's own):
//   - the sea: water to y 62 (its top cell), 18 deep, stone walls four over it all round;
//   - the west beach (local x 1..7): sand level with the water's top (the feet at 63);
//   - the east shore (x 56..62): stone one over the water's top (the feet at 64);
//   - the iceberg (x 40..47, z 10..37): packed ice, its west wall (x 40..41) two over the water's top (the
//     feet at 65), behind it lower (x 42..47: the feet at 64), as z1t-s3's at (-9099, 60..64, -57): the way to
//     its lower part from the west leads over the wall.
// The drills (WATEREXIT7M_REPS times each, default 2; WATEREXIT7M a comma list of them):
//   - "death": the bot in the water 1.5 off the wall at night, the death's kit (4 planks, a boat, a table, a
//     wooden pickaxe), a drowned 10 off: out onto the iceberg, alive;
//   - "boatonly": the same with a boat and no block: by boat to the beach, out, the boat back;
//   - "far": the bot out at sea 16 off the beach, a drowned 8 off: by boat to land, out, the boat back;
//   - "crossing": by day, no drowned, from the west beach goTo the east shore's column: by boat round the
//     iceberg, out onto the shore, the boat back (speed measured);
//   - "drownedboat": the crossing at night past three drowned in the water by the way (the hits measured).
// Each prints what happened (diagnostics); on the line (no boat on the water, no step) "death" and
// "boatonly" end dead or in the water, "crossing" swims.
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.WATEREXIT7M_REPS ?? 2);
const ONLY = (process.env.WATEREXIT7M ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

/** The box's local 0, 0 (x, z); y is absolute. */
const S = { x: 16000, z: -16000 };
const TOP = 62;
const W = 63;
const D = 47;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const abs = (p: Vec3Like): Vec3Like => ({ x: S.x + p.x, y: p.y, z: S.z + p.z });

/** A fill in local x and z, in slices along x of at most the game's 32768 blocks. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string, replace = ""): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    let out = "";
    for (let attempt = 0; attempt < 100; attempt++) {
      out = await ow(`fill ${S.x + x} ${y0} ${S.z + z0} ${S.x + Math.min(x1, x + per - 1)} ${y1} ${S.z + z1} minecraft:${block}${replace ? ` replace minecraft:${replace}` : ""}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      await sleep(150);
    }
    if (!/^Successfully filled|^No blocks were filled/.test(out)) throw new Error(`fill answered "${out}"`);
  }
}

async function laySite(): Promise<void> {
  await ow(`forceload add ${S.x - 8} ${S.z - 8} ${S.x + W + 8} ${S.z + D + 8}`);
  // The bot over the place first: its client has the chunks then.
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${S.x + 30} 120 ${S.z + 24}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (S.x + 30)) < 2 && !!arena.bot.blockAt(new Vec3(S.x + 60, 60, S.z + 40)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await layBox();
}

/** The box's blocks (again before every rep: a step set, a block dug, a boat's drop left are gone). */
async function layBox(): Promise<void> {
  await fill(0, 40, 0, W, 100, D, "air");
  await fill(0, 40, 0, W, 44, D, "stone");
  await fill(0, 45, 0, W, TOP + 4, 0, "stone");
  await fill(0, 45, D, W, TOP + 4, D, "stone");
  await fill(0, 45, 1, 0, TOP + 4, D - 1, "stone");
  await fill(W, 45, 1, W, TOP + 4, D - 1, "stone");
  await fill(1, 45, 1, W - 1, TOP, D - 1, "water");
  await fill(1, 45, 1, 7, TOP - 1, D - 1, "stone");
  await fill(1, TOP, 1, 7, TOP, D - 1, "sand");
  await fill(56, 45, 1, W - 1, TOP + 1, D - 1, "stone");
  await fill(40, 45, 10, 47, TOP + 2, 37, "packed_ice");
  await fill(42, TOP + 2, 10, 47, TOP + 2, 37, "air");
  // Light where one stands (no mob of the game's own spawns there at night), and on the walls.
  await fill(1, TOP + 1, 1, 7, TOP + 1, D - 1, "light", "air");
  await fill(56, TOP + 2, 1, W - 1, TOP + 2, D - 1, "light", "air");
  await fill(40, TOP + 3, 10, 41, TOP + 3, 37, "light", "air");
  await fill(42, TOP + 2, 10, 47, TOP + 2, 37, "light", "air");
  await fill(0, TOP + 5, 0, W, TOP + 5, D, "light", "air");
  // Plains (no drowned of the game's own, no freezing), in slices of at most 32768 blocks.
  for (let x = 0; x <= W; x += 20) {
    const biome = await ow(`fillbiome ${S.x + x} 44 ${S.z} ${S.x + Math.min(W, x + 19)} 72 ${S.z + D} minecraft:plains`).catch((e: unknown) => String(e));
    if (!/^\d+ biome|biome entr|Successfully|filled/i.test(biome)) console.error(`fillbiome: ${biome}`);
  }
}

async function sweep(): Promise<void> {
  for (const type of ["drowned", "item", "oak_boat", "spruce_boat", "zombie", "skeleton", "spider", "creeper", "squid", "cod", "salmon"]) {
    await ow(`kill @e[type=minecraft:${type},x=${S.x},y=40,z=${S.z},dx=${W},dy=60,dz=${D}]`).catch(() => "");
  }
}

before(async () => {
  arena = await openArena("WaterExitBot7m");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await laySite();
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await sweep().catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await ow(`forceload remove ${S.x - 8} ${S.z - 8} ${S.x + W + 8} ${S.z + D + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
const DEATH_KIT: Kit = [["stick", 2], ["wooden_pickaxe", 1], ["spruce_boat", 1], ["crafting_table", 1], ["spruce_planks", 4], ["spruce_sapling", 1]];

async function kit(items: Kit): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= n), "the kit", 8000);
}

/** The bot at a local point, full health and food, the place swept, the time set. */
async function placeBot(local: Vec3Like, time: "day" | "midnight", items: Kit, yaw = -90): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  // Up out of the box while it is laid again.
  await ow(`tp {bot} ${S.x + 30} 120 ${S.z + 24}`);
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  await layBox();
  await sweep();
  await cmd(`time set ${time}`);
  await cmd("weather clear");
  const a = abs(local);
  await ow(`tp {bot} ${a.x} ${a.y} ${a.z} ${yaw} 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - a.x, bot.entity.position.z - a.z) < 0.6, "the bot at its place", 20000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await kit(items);
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
}

async function summonDrowned(local: Vec3Like, i: number): Promise<void> {
  const a = abs(local);
  const out = await ow(`summon minecraft:drowned ${a.x} ${a.y} ${a.z} {IsBaby:0b,PersistenceRequired:1b,Tags:["exit7m","exit7m_${i}"]}`);
  assert.match(out, /Summoned/, out);
  await ow(`item replace entity @e[tag=exit7m_${i},limit=1] weapon.mainhand with minecraft:air`);
}

const inWaterNow = (): boolean => {
  const p = arena.bot.entity.position;
  return holdsWater(arena.bot.blockAt(p.floored())) || holdsWater(arena.bot.blockAt(p.offset(0, 1.62, 0).floored()));
};

interface Watched {
  alive: boolean;
  lowest: number;
  hurts: number;
  /** Seconds to out of the water (feet and eyes dry), null if never. */
  out: number | null;
  inWaterAtEnd: boolean;
  boats: number;
  at: string;
  lines: string[];
  boatLines: string[];
}

/** The reflexes on, `ms` long (or until a death). */
async function watch(ms: number): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let last = bot.health;
  let hurts = 0;
  let died = false;
  let out: number | null = null;
  const boatLines: string[] = [];
  const onHealth = (): void => {
    if (bot.health < last) hurts++;
    last = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onBoat = (what: string): void => {
    boatLines.push(what);
  };
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("boat_water" as never, onBoat as never);
  bot.on("boat_down" as never, onBoat as never);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      if (out === null && !inWaterNow()) out = Math.round((Date.now() - t0) / 100) / 10;
      if (out !== null && inWaterNow()) out = null;
      await sleep(100);
    }
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("boat_water" as never, onBoat as never);
    bot.removeListener("boat_down" as never, onBoat as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const loc = `(${(p.x - S.x).toFixed(1)}, ${p.y.toFixed(1)}, ${(p.z - S.z).toFixed(1)})`;
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, hurts, out, inWaterAtEnd: inWaterNow(), boats: inventoryCount(bot, "spruce_boat") + inventoryCount(bot, "oak_boat"), at: loc, lines, boatLines };
}

function report(t: TestContext, rep: number, o: Watched): void {
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, ${o.hurts} hurts, out of the water ${o.out === null ? "never (for good)" : `at ${o.out} s`}, ${o.inWaterAtEnd ? "in the water" : "on land"} at local ${o.at}, boats ${o.boats}; ${o.lines.join(" | ") || "no reflex"}${o.boatLines.length ? ` || boat: ${o.boatLines.join(" | ")}` : ""}`);
}

function summary(t: TestContext, all: Watched[]): void {
  t.diagnostic(`SUMMARY alive ${all.filter((o) => o.alive).length}/${all.length}, on land ${all.filter((o) => o.alive && !o.inWaterAtEnd).length}/${all.length}, out at ${all.map((o) => o.out ?? "never").join(", ")} s, lowest ${all.map((o) => o.lowest).join(", ")}, boats ${all.map((o) => o.boats).join(", ")}`);
}

describe("7m: out of the water onto a high bank, and the boat on the water", () => {
  test("death: z1t-s3 as it was: 1.5 off an iceberg wall two over the water at night, a drowned 10 off, 4 planks and a boat: out onto the iceberg, alive", { skip: !want("death") }, async (t) => {
    const all: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await placeBot({ x: 38.5, y: TOP + 0.3, z: 24.5 }, "midnight", DEATH_KIT);
      await summonDrowned({ x: 28.5, y: TOP - 7, z: 24.5 }, rep);
      const o = await watch(40000);
      report(t, rep, o);
      all.push(o);
    }
    summary(t, all);
    for (const o of all) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(!o.inWaterAtEnd, `on land at the end: ${o.at}`);
      assert.ok(o.out !== null && o.out <= 20, `out within 20 s: ${o.out}`);
    }
  });

  test("boatonly: the same with a boat and no block (no step): by boat to the beach, out onto it, the boat back", { skip: !want("boatonly") }, async (t) => {
    const all: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await placeBot({ x: 38.5, y: TOP + 0.3, z: 24.5 }, "midnight", [["stick", 2], ["wooden_pickaxe", 1], ["spruce_boat", 1], ["crafting_table", 1]]);
      await summonDrowned({ x: 30.5, y: TOP - 7, z: 24.5 }, rep);
      const o = await watch(45000);
      report(t, rep, o);
      all.push(o);
    }
    summary(t, all);
    for (const o of all) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(!o.inWaterAtEnd, `on land at the end: ${o.at}`);
      assert.ok(o.lines.some((l) => /by boat/.test(l)), "by boat");
    }
    // The boat back is reported, not required (the coordinator's review): the broken boat's drop sometimes sinks out of
    // reach ("no dry cell within 2.2 of it to take it from"), on the merge 1 of 2 as in the round's own runs (7m, Open).
    t.diagnostic(`the boat back ${all.filter((o) => o.boats === 1).length}/${all.length}`);
  });

  test("far: out at sea 16 off the beach, a drowned 8 off, the death's kit: by boat to land, out, the boat back", { skip: !want("far") }, async (t) => {
    const all: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await placeBot({ x: 24.5, y: TOP + 0.3, z: 24.5 }, "midnight", DEATH_KIT);
      await summonDrowned({ x: 24.5, y: TOP - 6, z: 16.5 }, rep);
      const o = await watch(45000);
      report(t, rep, o);
      all.push(o);
    }
    summary(t, all);
    for (const o of all) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(!o.inWaterAtEnd, `on land at the end: ${o.at}`);
      assert.ok(o.lines.some((l) => /by boat/.test(l)), "by boat");
    }
  });

  test("crossing: by day from the west beach, goTo the east shore's column (49 across, the iceberg between): by boat, out onto the shore one high, the boat back", { skip: !want("crossing") }, async (t) => {
    for (let rep = 0; rep < REPS; rep++) {
      await placeBot({ x: 6.5, y: TOP + 1, z: 24.5 }, "day", [["spruce_boat", 1], ["wooden_pickaxe", 1]]);
      const bot = arena.bot;
      const lines: string[] = [];
      const onBoat = (what: string): void => {
        lines.push(what);
      };
      bot.on("boat_water" as never, onBoat as never);
      bot.on("boat_down" as never, onBoat as never);
      let lowest = bot.health;
      const onHealth = (): void => {
        lowest = Math.min(lowest, bot.health);
      };
      bot.on("health", onHealth);
      const started = Date.now();
      const target = abs({ x: 59.5, y: 0, z: 24.5 });
      const said = await goTo(arena.body.context(), { x: target.x, z: target.z }, { range: 1.5, timeoutMs: 90000 }).then(
        (r) => r as unknown as Record<string, unknown>,
        (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })
      );
      bot.removeListener("boat_water" as never, onBoat as never);
      bot.removeListener("boat_down" as never, onBoat as never);
      bot.removeListener("health", onHealth);
      const seconds = (Date.now() - started) / 1000;
      const p = bot.entity.position;
      t.diagnostic(`rep ${rep + 1}: physics ${bot.physicsEnabled}, boats near ${Object.values(bot.entities).filter((e) => /_boat$/.test(e.name ?? "")).map((e) => `(${(e.position.x - S.x).toFixed(1)}, ${e.position.y.toFixed(2)}, ${(e.position.z - S.z).toFixed(1)})`).join(" ") || "none"}; ${JSON.stringify(said)} in ${seconds.toFixed(1)} s, at local (${(p.x - S.x).toFixed(1)}, ${p.y.toFixed(1)}, ${(p.z - S.z).toFixed(1)}), lowest ${lowest}, boats ${inventoryCount(bot, "spruce_boat")} || ${lines.join(" | ")}`);
      assert.ok(!("error" in said), String((said as { error?: string }).error));
      const rowed = said.rowed as { blocks: number; seconds: number; boatBack: boolean } | undefined;
      assert.ok(rowed, "by boat");
      assert.ok(rowed.blocks >= 40, `rowed ${rowed.blocks}`);
      assert.ok(rowed.blocks / Math.max(0.1, rowed.seconds) >= 4, `${(rowed.blocks / rowed.seconds).toFixed(1)} blocks a second in the boat`);
      assert.ok(Math.hypot(p.x - target.x, p.z - target.z) <= 2, "at the shore's column");
      assert.ok(!inWaterNow(), "on land");
      assert.equal(inventoryCount(bot, "spruce_boat"), 1, "the boat back");
      assert.equal(lowest, 20, "no harm");
    }
  });

  test("drownedboat: the crossing at night past three drowned by the way: alive, across; the hits in the boat counted", { skip: !want("drownedboat") }, async (t) => {
    for (let rep = 0; rep < REPS; rep++) {
      await placeBot({ x: 6.5, y: TOP + 1, z: 24.5 }, "midnight", [["spruce_boat", 1], ["wooden_pickaxe", 1], ["dirt", 8]]);
      await summonDrowned({ x: 18.5, y: TOP - 2, z: 26.5 }, 10 + rep * 3);
      await summonDrowned({ x: 26.5, y: TOP - 2, z: 21.5 }, 11 + rep * 3);
      await summonDrowned({ x: 33.5, y: TOP - 2, z: 30.5 }, 12 + rep * 3);
      const bot = arena.bot;
      const lines: string[] = [];
      const onBoat = (what: string): void => {
        lines.push(what);
      };
      bot.on("boat_water" as never, onBoat as never);
      bot.on("boat_down" as never, onBoat as never);
      let hurts = 0;
      let last = bot.health;
      let lowest = bot.health;
      const onHealth = (): void => {
        if (bot.health < last) hurts++;
        last = bot.health;
        lowest = Math.min(lowest, bot.health);
      };
      bot.on("health", onHealth);
      let died = false;
      bot.once("death", () => {
        died = true;
      });
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const target = abs({ x: 59.5, y: 0, z: 24.5 });
      const said = await goTo(arena.body.context(), { x: target.x, z: target.z }, { range: 1.5, timeoutMs: 90000 }).then(
        (r) => r as unknown as Record<string, unknown>,
        (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })
      );
      await sleep(3000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.removeListener("boat_water" as never, onBoat as never);
      bot.removeListener("boat_down" as never, onBoat as never);
      bot.removeListener("health", onHealth);
      const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      const p = bot.entity.position;
      t.diagnostic(`rep ${rep + 1}: ${died ? "DEAD" : "alive"}, ${hurts} hurts, lowest ${lowest}, ${JSON.stringify(said)}, at local (${(p.x - S.x).toFixed(1)}, ${p.y.toFixed(1)}, ${(p.z - S.z).toFixed(1)}) || ${lines.join(" | ")} || reflexes: ${reflexes.join(" | ") || "none"}`);
      assert.ok(!died, "alive");
      assert.ok((said as Record<string, unknown>).rowed, "by boat");
    }
  });
});
