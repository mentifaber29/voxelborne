// Round 7p on the server (docs/phases/7p.md). z1v-s8 (2026-11-22, the line d6432ed) died 62.3 min in: bare but for a
// shield, with a stone sword and an iron pickaxe, mc.exploreCave at y -40 walked from a ledge into the pool of flowing
// lava one down in the floor beside it (20 to 8 in 1.5 s), and with no water bucket burned to death in 15 s.
//  1. the spot itself (the fixture 7p-z1v-s8-spot: the box read on the run's server after the death, laid in place, so
//     the caves round it are the generated ones): the bot with the run's kit (and since 7p's third part an iron
//     chestplate and boots: the call wants armour now) where the call's walk began, the model's
//     call made as in the run, the reflexes on; every tick the box's gap to the nearest lava cell at its feet, below
//     them or at its head, and the ticks in lava (the server's rule). On the line the walk went along the pool's edge
//     (the box 0.3 from it, measured); since 7p no step of a cave's walk is beside lava. Fire resistance keeps a touch
//     on the line from ending the measure (no rule of the walk reads it).
//  2. burning out of the lava with a water bucket carried (lavaEscape.ts's quench and putOutFire, 6d): a touch at
//     health 12 (8 left and alight), the bot one cell into a pool of lava at full health (escape_lava, then the
//     bucket), the bot in a fire (on netherrack) at health 8: each time the fire put out with the bucket, alive.
//  3. the water bucket as early kit (earlyGear.ts, 7p): an iron pickaxe and a shield, 3 iron ingots, a crafting table
//     and water near: between programs the body makes a bucket and fills it; without water near it carries the bucket
//     empty and fills it once water comes near.
// Natural spawning off (set back after). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetCave, forgetCaveCues, type ExploreCaveResult } from "./caves";
import { inventoryCount } from "./items";
import { boxInLava } from "./lavaFlow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.CAVE_LAVA_REPS ?? 1);
let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const SITE = "7p-z1v-s8-spot";
/** Where the call's walk began: the run's recentre_kept put the body here 0.4 s into the call (the ledge's cell east, on its block). */
const START = { x: -6688.5, y: -40, z: -10977.5 };
/** The run's inventory at the call (the hotbar's blocks first, as the pathfinder takes them). */
const RUN_KIT: Array<[string, number]> = [
  ["cobbled_deepslate", 64],
  ["iron_pickaxe", 1],
  ["cobbled_deepslate", 64],
  ["stone_sword", 1],
  ["cobblestone", 69],
  ["melon_slice", 6],
  ["cooked_rabbit", 4],
  ["raw_iron", 8],
  ["jungle_planks", 11],
  ["stick", 5],
  ["tuff", 28],
  ["gravel", 14],
  ["raw_gold", 3],
  ["raw_copper", 8],
  ["oak_log", 1]
];

before(async () => {
  arena = await openArena("CaveLavaBot");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

interface LavaWatch {
  ticks: number;
  inLava: number;
  /** The least gap (blocks, across) between the box and a lava cell at the feet's level, one below or the head's. */
  gap: number;
  where: string;
  died: boolean;
  stop(): void;
}

/** Every physics tick: the box in lava (the server's rule) and its gap to the lava round it. */
function watchLava(): LavaWatch {
  const bot = arena.bot;
  const w: LavaWatch = { ticks: 0, inLava: 0, gap: Infinity, where: "no lava within 2", died: false, stop: () => undefined };
  const onTick = (): void => {
    const p = bot.entity?.position;
    if (!p) return;
    w.ticks++;
    if (boxInLava((q) => bot.blockAt(q), p)) w.inLava++;
    const fy = Math.floor(p.y);
    for (let x = Math.floor(p.x) - 2; x <= Math.floor(p.x) + 2; x++) {
      for (let z = Math.floor(p.z) - 2; z <= Math.floor(p.z) + 2; z++) {
        for (let y = fy - 1; y <= fy + 1; y++) {
          if (bot.blockAt(new Vec3(x, y, z))?.name !== "lava") continue;
          const gx = Math.max(x - (p.x + 0.3), p.x - 0.3 - (x + 1), 0);
          const gz = Math.max(z - (p.z + 0.3), p.z - 0.3 - (z + 1), 0);
          const g = Math.hypot(gx, gz);
          if (g < w.gap) {
            w.gap = g;
            w.where = `the box ${g.toFixed(2)} from the lava at ${x},${y},${z} with the feet at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
          }
        }
      }
    }
  };
  const onDeath = (): void => {
    w.died = true;
  };
  bot.on("physicsTick", onTick);
  bot.on("death", onDeath);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("death", onDeath);
  };
  return w;
}

describe("z1v-s8's spot: the cave's walk from the ledge beside the pool of flowing lava", () => {
  before(async () => {
    setPerception(arena.bot, VANILLA);
  });
  after(async () => {
    arena.body.reflexes.stop();
    setPerception(arena.bot, OPEN);
  });

  test("mc.exploreCave as the model called it: never in the lava, never beside it", async (t: TestContext) => {
    const site = readSite(SITE);
    const K = site.kept;
    const results: Array<{ inLava: number; gap: number; said: string }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      arena.body.reflexes.stop();
      await ow(`tp {bot} ${START.x} ${START.y + 2} ${START.z}`);
      await laySite(ow, site);
      await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`);
      // The pool as the run met it: its source in the wall and the flow over the floor below (17 cells).
      await eventually(() => arena.bot.blockAt(new Vec3(-6691, -40, -10982))?.name === "lava" && arena.bot.blockAt(new Vec3(-6689, -41, -10980))?.name === "lava", "the pool at the client", 20000);
      await ow(`tp {bot} ${START.x} ${START.y} ${START.z} -90 20`);
      await eventually(() => Math.abs(arena.bot.entity.position.y - START.y) < 0.1 && arena.bot.entity.onGround, "on the ledge", 15000);
      await arena.cmd("clear {bot}");
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      await arena.cmd("effect give {bot} minecraft:fire_resistance 200 0 true");
      for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
      await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
      // Since 7p (section 7) the call wants 8 points of armour: an iron chestplate and boots worn, so that the walk is
      // measured on the fix as on the line (the run's own kit, a shield and no armour, is refused there now).
      await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
      await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
      // 9d: the call wants full gear (18 with the shield): the iron leggings too.
      await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
      await eventually(() => inventoryCount(arena.bot, "cobblestone") >= 69 && arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[8]?.name === "iron_boots" && arena.bot.inventory.slots[7]?.name === "iron_leggings", "the run's kit", 10000);
      forgetCave(arena.bot);
      forgetCaveCues(arena.bot);
      await sleep(1500);
      const trail: string[] = [];
      const t0 = Date.now();
      const onTrail = (l: unknown): void => {
        trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${String(l)}`);
      };
      arena.bot.on("cave_explore" as never, onTrail as never);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const w = watchLava();
      let said = "";
      try {
        const out = await arena.body.runProgram("return await mc.exploreCave({want:{iron:12,gold:5},maxSeconds:60});", { timeoutMs: 90000 });
        const v = out.value as ExploreCaveResult | undefined;
        said = v ? `${v.stoppedBecause}; got ${JSON.stringify(v.got)}; ${v.seconds} s, walked ${v.walked}, stands ${v.stands}` : `${out.status}: ${JSON.stringify(out.error)}`;
      } finally {
        w.stop();
        arena.body.reflexes.stop();
        arena.bot.removeListener("cave_explore" as never, onTrail as never);
      }
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor).filter((l) => /lava|fire|burn/.test(l));
      t.diagnostic(`#${rep + 1}: ${w.inLava} ticks in lava of ${w.ticks}; ${w.where}; ${said}\n  reflexes: ${lines.join(" | ") || "none"}\n  ${trail.join("\n  ")}`);
      results.push({ inLava: w.inLava, gap: w.gap, said });
    }
    for (const r of results) {
      assert.equal(r.inLava, 0, `in the lava: ${r.said}`);
      assert.ok(r.gap >= 0.5, `beside the lava (gap ${r.gap.toFixed(2)}): ${r.said}`);
    }
  });
});

describe("burning out of the lava, a water bucket carried", () => {
  /** The arena reset, health set by damage (none of it armour's), the kit given; the bot standing. */
  async function ready(health: number, kit: Array<[string, number]>): Promise<void> {
    await arena.reset();
    for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.health >= 20 && kit.every(([item]) => inventoryCount(arena.bot, item) > 0), "standing, full health, the kit", 8000);
    if (health < 20) {
      await arena.cmd(`damage {bot} ${20 - health} minecraft:generic`);
      await eventually(() => Math.abs(arena.bot.health - health) < 0.6, `health ${health}`, 5000);
    }
    await sleep(500);
  }
  /** Watches until the fire is out and the reflexes are quiet (or 18 s): the seconds alight, the lowest health, died. */
  async function burning(start: number): Promise<{ burned: number; lowest: number; died: boolean }> {
    const bot = arena.bot;
    let died = false;
    const onDeath = (): void => {
      died = true;
    };
    bot.on("death", onDeath);
    let burned = 0;
    let lowest = bot.health;
    const deadline = Date.now() + 18000;
    try {
      while (Date.now() < deadline && !died) {
        lowest = Math.min(lowest, bot.health);
        if (onFire(bot.entity)) burned = Date.now() - start;
        else if (Date.now() - start > 2500 && arena.body.reflexes.reacting === null) break;
        await sleep(100);
      }
    } finally {
      bot.removeListener("death", onDeath);
    }
    return { burned: Math.round(burned / 100) / 10, lowest: Math.round(lowest * 10) / 10, died };
  }

  test("a touch of lava at health 12 (8 left, alight): the fire put out with the bucket, alive", async (t: TestContext) => {
    await ready(12, [["water_bucket", 1], ["cobblestone", 16]]);
    const feet = arena.bot.entity.position.floored();
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await ow(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:lava`);
      await sleep(150);
      await ow(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:air`);
      const t0 = Date.now();
      await eventually(() => onFire(arena.bot.entity), "alight", 3000).catch(() => undefined);
      const r = await burning(t0);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor);
      t.diagnostic(`burned ${r.burned} s, lowest health ${r.lowest}, died ${r.died}, water bucket ${inventoryCount(arena.bot, "water_bucket")}; ${lines.join(" | ")}`);
      assert.ok(!r.died && arena.bot.health > 0, `died: ${lines.join(" | ")}`);
      assert.ok(r.burned <= 5, `burned ${r.burned} s`);
      assert.ok(lines.some((l) => /put out with the water bucket/.test(l)), lines.join(" | "));
    } finally {
      arena.body.reflexes.stop();
    }
  });

  test("in a pool of lava one step from its shore, full health: escape_lava steps out, the bucket puts the fire out, alive", async (t: TestContext) => {
    await ready(20, [["water_bucket", 1], ["cobblestone", 16]]);
    // A pool one deep in the floor east of the bot, 3 by 3 (sources: lava on the barrier under the floor); the bot in
    // its west column's middle, the shore one step west (as z1v-s8 stood, one cell in).
    const c = arena.at(5, -1, 0);
    await ow(`fill ${c.x - 1} ${c.y} ${c.z - 1} ${c.x + 1} ${c.y} ${c.z + 1} minecraft:lava`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await ow(`tp {bot} ${c.x - 0.5} ${c.y} ${c.z + 0.5}`);
      const t0 = Date.now();
      await eventually(() => onFire(arena.bot.entity), "alight", 3000).catch(() => undefined);
      const r = await burning(t0);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor);
      t.diagnostic(`burned ${r.burned} s, lowest health ${r.lowest}, died ${r.died}; ${lines.join(" | ")}`);
      assert.ok(!r.died && arena.bot.health > 0, `died: ${lines.join(" | ")}`);
      assert.ok(lines.some((l) => /^escape_lava/.test(l)), lines.join(" | "));
      assert.ok(lines.some((l) => /put out with the water bucket/.test(l)), lines.join(" | "));
      assert.ok(r.burned <= 6, `burned ${r.burned} s`);
    } finally {
      arena.body.reflexes.stop();
      await ow(`fill ${c.x - 1} ${c.y} ${c.z - 1} ${c.x + 1} ${c.y} ${c.z + 1} minecraft:stone`).catch(() => undefined);
    }
  });

  test("in a fire at health 8: out of it, the fire put out with the bucket, alive", async (t: TestContext) => {
    await ready(8, [["water_bucket", 1], ["cobblestone", 16]]);
    const feet = arena.bot.entity.position.floored();
    const cursor = arena.body.events.cursor();
    try {
      // Fire that stays: on netherrack, 3 by 3 round the feet (out of it is a step through fire).
      await ow(`fill ${feet.x - 1} ${feet.y - 1} ${feet.z - 1} ${feet.x + 1} ${feet.y - 1} ${feet.z + 1} minecraft:netherrack`);
      await ow(`fill ${feet.x - 1} ${feet.y} ${feet.z - 1} ${feet.x + 1} ${feet.y} ${feet.z + 1} minecraft:fire`);
      const t0 = Date.now();
      // old3 (docs/phases/old3.md): alight first, the reflexes after. A player catches fire only after 20 ticks in a fire
      // (the game's fire-immune ticks of a player; the fire block counts them up), and out_of_fire
      // now steps out in 0.7 s: started with the fire it was out before it caught fire ("burned 0 s", no bucket wanted), so the
      // case this test is for (the bot burning, at 8) never came. Its out_of_fire and its bucket are measured from alight.
      await eventually(() => onFire(arena.bot.entity), "alight", 3000).catch(() => undefined);
      arena.body.reflexes.start();
      const r = await burning(t0);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor);
      t.diagnostic(`burned ${r.burned} s, lowest health ${r.lowest}, died ${r.died}; ${lines.join(" | ")}`);
      assert.ok(!r.died && arena.bot.health > 0, `died: ${lines.join(" | ")}`);
      assert.ok(lines.some((l) => /put out with the water bucket/.test(l)), lines.join(" | "));
      assert.ok(r.burned <= 6, `burned ${r.burned} s`);
    } finally {
      arena.body.reflexes.stop();
      await ow(`fill ${feet.x - 1} ${feet.y} ${feet.z - 1} ${feet.x + 1} ${feet.y} ${feet.z + 1} minecraft:air`).catch(() => undefined);
    }
  });
});

describe("the water bucket as early kit", () => {
  /** The arena with a crafting table 2 east, the kit: an iron pickaxe, a shield in the off hand, 3 iron ingots, `extra`. */
  async function kitted(extra: Array<[string, number]> = []): Promise<void> {
    await arena.reset();
    const table = arena.at(2, 0, 2);
    await ow(`setblock ${table.x} ${table.y} ${table.z} minecraft:crafting_table`);
    for (const [item, n] of [["iron_pickaxe", 1], ["stone_sword", 1], ["iron_ingot", 3], ["cooked_beef", 8], ...extra] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await eventually(() => inventoryCount(arena.bot, "iron_ingot") === 3 && arena.bot.inventory.slots[45]?.name === "shield", "the kit", 8000);
    await sleep(500);
  }

  test("an iron pickaxe and a shield, 3 iron ingots, a table and water near: a bucket made and filled between programs", async (t: TestContext) => {
    await kitted();
    // A puddle in the floor 3 west: a water source on the barrier under the floor.
    const water = arena.at(-3, -1, 0);
    await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:water`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => inventoryCount(arena.bot, "water_bucket") === 1, "a water bucket", 45000).catch(() => undefined);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 10000).catch(() => undefined);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor).filter((l) => /^early_gear/.test(l));
      t.diagnostic(`water bucket ${inventoryCount(arena.bot, "water_bucket")}, bucket ${inventoryCount(arena.bot, "bucket")}, iron ingots ${inventoryCount(arena.bot, "iron_ingot")}; ${lines.join(" | ")}`);
      assert.equal(inventoryCount(arena.bot, "water_bucket"), 1, lines.join(" | "));
      assert.equal(inventoryCount(arena.bot, "bucket"), 0);
      assert.equal(inventoryCount(arena.bot, "iron_ingot"), 0);
      assert.ok(lines.some((l) => /bucket/.test(l)), lines.join(" | "));
    } finally {
      arena.body.reflexes.stop();
      await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:stone`).catch(() => undefined);
    }
  });

  test("no water near: the bucket carried empty, filled once water comes near", async (t: TestContext) => {
    await kitted();
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const water = arena.at(3, -1, -2);
    try {
      await eventually(() => inventoryCount(arena.bot, "bucket") === 1, "a bucket", 45000);
      await sleep(6000);
      assert.equal(inventoryCount(arena.bot, "water_bucket"), 0, "no water to fill it at");
      await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:water`);
      await eventually(() => inventoryCount(arena.bot, "water_bucket") === 1, "the bucket filled", 30000).catch(() => undefined);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 10000).catch(() => undefined);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor).filter((l) => /^early_gear/.test(l));
      t.diagnostic(`water bucket ${inventoryCount(arena.bot, "water_bucket")}, bucket ${inventoryCount(arena.bot, "bucket")}; ${lines.join(" | ")}`);
      assert.equal(inventoryCount(arena.bot, "water_bucket"), 1, lines.join(" | "));
    } finally {
      arena.body.reflexes.stop();
      await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:stone`).catch(() => undefined);
    }
  });
});
