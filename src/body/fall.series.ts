// The counted series of the fall reflex (phase 4g): falls of every height, start, landing,
// dimension and state of the bot, each series printed as one line "FALLSERIES {...}". Not a
// server test (it takes about half an hour): run it on one server of the pool with
//   npx tsx --test src/body/fall.series.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fallDamage } from "./fallBreak";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { DEEP, END, NETHER, PAD, SKY, allCaught, drop, eventuallyLanded, fillIn, inDim, ledge, onPad, pillar, releaseSites, series, stall, summary, thrown, useArena, type Fall } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

before(async () => {
  arena = await openArena("FallTestBot");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await releaseSites();
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
});

const all = allCaught;

describe("falls by height", () => {
  for (const [height, n] of [[5, 10], [10, 20], [23, 20], [40, 20], [80, 10], [119, 10]] as const) {
    test(`from ${height} onto flat ground: ${n} falls, every one caught, and the water back in the bucket`, async () => {
      const s = await series(`height ${height}`, n, { height });
      assert.ok(all(s), JSON.stringify(summary(s)));
      assert.ok(s.falls.every((f) => f.bucketAfter === "water_bucket"), JSON.stringify(summary(s)));
    });
  }
  test("from 248 (the deep site, near terminal speed): 5 falls, counted", async () => {
    const s = await series("height 248", 5, { site: DEEP, height: 248 });
    assert.ok(s.falls.filter((f) => f.caught).length >= 3, JSON.stringify(summary(s)));
  });
  for (const height of [10, 23, 40]) {
    test(`baseline, the reflex off: from ${height}, the fall takes what the game says`, async () => {
      const s = await series(`height ${height}, reflex off`, 3, { height, reflex: false });
      for (const f of s.falls) assert.ok(Math.abs(f.healthBefore - f.lowest - Math.min(20, fallDamage(height))) <= 1 || f.died, JSON.stringify(summary(s)));
    });
  }
});

describe("falls that start sideways", () => {
  test("walked off a ledge 23 up: caught", async () => {
    const s = await series("walked off, 23", 5, { height: 23, start: ledge("walk") });
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
  test("sprint-jumped off a ledge 23 up: caught where it lands", async () => {
    const s = await series("sprint-jumped off, 23", 5, { height: 23, start: ledge("sprintjump") });
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
  test("thrown by a wind charge 23 up: counted", async () => {
    const s = await series("thrown, 23", 5, { height: 23, start: thrown });
    console.log(`FALLNOTE thrown: ${JSON.stringify(s.falls.map((f) => f.report?.landedAt))}`);
    assert.ok(s.falls.filter((f) => f.caught).length >= 4, JSON.stringify(summary(s)));
  });
});

describe("what it lands on", () => {
  test("a one-block pillar's top, 23 down, and its edge with the middle 0.25 over the air", async () => {
    const top = await series("pillar top", 5, { height: 23, landing: pillar(10) });
    const edge = await series("pillar edge", 5, { height: 23, landing: pillar(10), dx: 0.75 });
    assert.ok(all(top), JSON.stringify(summary(top)));
    assert.ok(edge.falls.filter((f) => f.caught).length >= 4, JSON.stringify(summary(edge)));
  });
  for (const [label, block, offset, single] of [
    ["a bottom slab", "stone_slab[type=bottom]", 0.5, false],
    ["stairs (the low step)", "stone_stairs[facing=east,half=bottom]", 0.5, true],
    ["glass", "glass", 1, false],
    ["obsidian", "obsidian", 1, false],
    ["a carpet on stone", "white_carpet", 0.0625, false]
  ] as const) {
    test(`${label}, 23 down: caught`, async () => {
      // The low step of stairs facing east is their west half: land there.
      const dx = label.startsWith("stairs") ? -0.3 : 0;
      const s = await series(label, 3, { height: 23, landing: onPad(`minecraft:${block}`, offset, { single }), dx });
      assert.ok(all(s), JSON.stringify(summary(s)));
    });
  }
  // Blocks that take the water in below their top (waterlogged): open, the reflex leaves them alone;
  // with a full block beside the cell above, it pours against that block's side.
  for (const [label, block, offset] of [
    ["leaves", "oak_leaves[persistent=true]", 1],
    ["iron bars (the End's cages)", "iron_bars", 1],
    ["a fence", "oak_fence", 1.5],
    ["a glass pane", "glass_pane", 1]
  ] as const) {
    test(`${label}, open, 10 down: the bucket not used, and what the fall does`, async () => {
      const s = await series(`${label}, open`, 3, { height: 10, landing: onPad(`minecraft:${block}`, offset) });
      assert.ok(s.falls.every((f) => f.bucketAfter === "water_bucket" && !f.report?.placed), JSON.stringify(summary(s)));
    });
    test(`${label} with a full block beside the cell above, 23 down: poured against that block, caught`, async () => {
      const s = await series(`${label}, a block beside`, 3, { height: 23, landing: onPad(`minecraft:${block}`, offset, { wall: true }) });
      assert.ok(all(s), JSON.stringify(summary(s)));
    });
  }
  test("a pool already there: nothing to do, no damage, the bucket full", async () => {
    const s = await series("pool", 3, { height: 23, landing: async (site) => {
      await fillIn(site.dim, { x: site.x - 1, y: site.top, z: site.z - 1 }, { x: site.x + 1, y: site.top + 1, z: site.z + 1 }, "minecraft:water");
      return site.top;
    } });
    assert.ok(all(s) && s.falls.every((f) => f.report === null && f.bucketAfter === "water_bucket"), JSON.stringify(summary(s)));
  });
  test("lava: nothing to do with the bucket; what happens is counted", async () => {
    const s = await series("lava", 2, { height: 23, landing: async (site) => {
      await fillIn(site.dim, { x: site.x - 1, y: site.top, z: site.z - 1 }, { x: site.x + 1, y: site.top, z: site.z + 1 }, "minecraft:lava");
      return site.top;
    } });
    assert.ok(s.falls.every((f) => f.report === null), JSON.stringify(summary(s)));
  });
});

describe("where it falls", () => {
  test("down a one-wide shaft 23 deep: caught at its bottom", async () => {
    const s = await series("shaft", 5, { height: 23, landing: async (site) => {
      await fillIn(site.dim, { x: site.x - 1, y: site.top, z: site.z - 1 }, { x: site.x + 1, y: site.top + 24, z: site.z + 1 }, "minecraft:stone");
      await fillIn(site.dim, { x: site.x, y: site.top, z: site.z }, { x: site.x, y: site.top + 24, z: site.z }, "minecraft:air");
      return site.top;
    } });
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
  test("off a ledge under a low roof: caught", async () => {
    const s = await series("low roof", 3, { height: 23, start: async (site, surface, height) => {
      const y = surface + height - 1;
      await fillIn(site.dim, { x: site.x - 3, y: y + 3, z: site.z }, { x: site.x - 2, y: y + 3, z: site.z }, "minecraft:stone");
      await ledge("walk")(site, surface, height);
      await fillIn(site.dim, { x: site.x - 3, y: y + 3, z: site.z }, { x: site.x - 2, y: y + 3, z: site.z }, "minecraft:air");
    } });
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
  test("through a breath cloud lying at the landing: the fall caught, then the breath reflex", async () => {
    const s = await series("breath at the landing", 3, { height: 23, during: async (site) => {
      await inDim(site.dim, `summon minecraft:area_effect_cloud ${site.x + 0.5} ${site.top} ${site.z + 0.5} {Radius:3.0f,Duration:200,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
    } });
    await inDim(SKY.dim, `kill @e[type=minecraft:area_effect_cloud,x=${SKY.x},y=${SKY.top},z=${SKY.z},distance=..20]`);
    console.log(`FALLNOTE breath: ${JSON.stringify(s.falls.map((f) => f.report?.detail))}`);
    assert.ok(s.falls.every((f) => f.report?.placed), JSON.stringify(summary(s)));
  });
});

describe("other dimensions", () => {
  test("the End: caught on a pad 23 down", async () => {
    const s = await series("the End, 23", 5, { site: END, height: 23 });
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
  test("the End's void: nothing to do, the bucket not used", async () => {
    const s = await series("the End's void", 1, { site: END, height: 23, landing: async (site) => {
      await fillIn(site.dim, { x: site.x - PAD, y: site.top - 1, z: site.z - PAD }, { x: site.x + PAD, y: site.top - 1, z: site.z + PAD }, "minecraft:air");
      await fillIn(site.dim, { x: site.x - PAD - 1, y: site.top - 2, z: site.z - PAD - 1 }, { x: site.x + PAD + 1, y: site.top - 2, z: site.z + PAD + 1 }, "minecraft:air");
      return site.top;
    } });
    assert.ok(s.falls.every((f) => f.report === null), JSON.stringify(summary(s)));
    // The floor under the site again for later falls there.
    await fillIn(END.dim, { x: END.x - PAD - 1, y: END.top - 2, z: END.z - PAD - 1 }, { x: END.x + PAD + 1, y: END.top - 2, z: END.z + PAD + 1 }, "minecraft:barrier");
  });
  test("the Nether: water evaporates, so the reflex does not try, and the bucket stays full", async () => {
    const s = await series("the Nether, 10", 3, { site: NETHER, height: 10 });
    assert.ok(s.falls.every((f) => f.report === null && f.bucketAfter === "water_bucket"), JSON.stringify(summary(s)));
  });
});

describe("what the bot was doing", () => {
  for (const bucket of ["hotbar", "inventory", "offhand"] as const) {
    test(`the bucket in the ${bucket}: 23 down, caught`, async () => {
      const s = await series(`bucket in ${bucket}`, 5, { height: 23, bucket });
      assert.ok(all(s), JSON.stringify(summary(s)));
    });
  }
  test("a bow drawn: the draw stops, no arrow shot, caught", async () => {
    let arrows = 0;
    const s = await series("bow drawn", 3, {
      height: 23,
      bucket: "hotbar",
      extra: ["bow", "arrow"],
      setup: async () => {
        arena.bot.setQuickBarSlot(1);
        await sleep(100);
        arrows = inventoryCount(arena.bot, "arrow");
        arena.bot.activateItem();
        await sleep(300);
      }
    });
    assert.ok(all(s), JSON.stringify(summary(s)));
    assert.equal(inventoryCount(arena.bot, "arrow"), arrows, "no arrow shot");
  });
  test("eating: the meal stops, caught", async () => {
    const s = await series("eating", 3, {
      height: 23,
      bucket: "hotbar",
      extra: ["bread"],
      setup: async () => {
        // The saturation every drop starts with keeps the food bar full: off first.
        await arena.cmd("effect clear {bot} minecraft:saturation");
        // The saturation points (20 after the drop's start) go first: 4 s of it to reach the food bar.
        await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
        await eventually(() => arena.bot.food < 18, "hungry", 8000);
        await arena.cmd("effect clear {bot} minecraft:hunger");
        arena.bot.setQuickBarSlot(1);
        await sleep(100);
        arena.bot.activateItem();
        await sleep(200);
      }
    });
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
  for (const [label, code] of [
    ["a program digging", `await mc.mine({ x: ${SKY.x + 2}, y: ${SKY.top + 23}, z: ${SKY.z} }, { allowNoDrop: true });`],
    ["a program placing", `for (let i = 0; i < 8; i++) { await mc.place("cobblestone", { x: ${SKY.x + 2}, y: ${SKY.top + 23}, z: ${SKY.z - 2} + (i % 4) }).catch(() => undefined); await mc.wait(200); }`],
    ["the pathfinder walking", `await mc.goTo({ x: ${SKY.x + 3}, y: ${SKY.top + 23}, z: ${SKY.z} }, { range: 0 });`]
  ] as const) {
    test(`${label}, the floor taken from under it 23 up: the program cut, caught`, async () => {
      let program: Promise<{ status: string; error?: { message: string } }> | null = null;
      const s = await series(label, 3, {
        height: 23,
        bucket: "hotbar",
        extra: ["diamond_pickaxe", "cobblestone"],
        start: async (site, surface, height) => {
          const y = surface + height - 1;
          // A bridge west to east at the height; obsidian at its east end to dig.
          await fillIn(site.dim, { x: site.x - 3, y, z: site.z }, { x: site.x + 3, y, z: site.z }, "minecraft:stone");
          await fillIn(site.dim, { x: site.x + 2, y: y + 1, z: site.z }, { x: site.x + 2, y: y + 1, z: site.z }, label.includes("digging") ? "minecraft:obsidian" : "minecraft:air");
          await inDim(site.dim, `tp {bot} ${site.x + 0.5} ${y + 1} ${site.z + 0.5}`);
          await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - (y + 1)) < 0.1, "on the bridge", 10000);
          if (label.includes("pathfinder")) await inDim(site.dim, `tp {bot} ${site.x - 2.5} ${y + 1} ${site.z + 0.5}`);
          program = arena.body.runProgram(code.replace(`${SKY.top + 23}`, String(y + 1)), { timeoutMs: 30000 });
          await sleep(label.includes("pathfinder") ? 900 : 1200);
          // The whole bridge gone at once: under the bot wherever it is.
          await fillIn(site.dim, { x: site.x - 3, y, z: site.z }, { x: site.x + 3, y, z: site.z }, "minecraft:air");
        }
      });
      const result = await (program as unknown as Promise<{ status: string; error?: { message: string } }>);
      console.log(`FALLNOTE ${label}: ${result.status} ${result.error?.message ?? ""}`);
      assert.ok(all(s), JSON.stringify(summary(s)));
    });
  }
  test("low health: a fall it would survive (10 at health 8) and one it would not (15 at health 8), both caught", async () => {
    const survive = await series("health 8, 10 down", 3, { height: 10, health: 8 });
    const die = await series("health 8, 15 down", 3, { height: 15, health: 8 });
    assert.ok(all(survive) && all(die), JSON.stringify([summary(survive), summary(die)]));
  });
  test("twice in a row: the water taken up in between, the second fall caught too", async () => {
    const falls: Fall[] = [];
    for (let i = 0; i < 5; i++) {
      falls.push(await drop({ height: 23 }));
      // At once again from where it stands, the bucket as the first fall left it.
      const second = await (async (): Promise<Fall> => {
        arena.body.reflexes.start();
        const before = arena.bot.health;
        let lowest = before;
        const onHealth = (): void => {
          lowest = Math.min(lowest, arena.bot.health);
        };
        arena.bot.on("health", onHealth);
        const reports = arena.body.reflexes.fall.reportsTotal;
        await inDim(SKY.dim, `tp {bot} ${SKY.x + 0.5} ${SKY.top + 23} ${SKY.z + 0.5}`);
        await eventually(() => !arena.bot.entity.onGround, "the second fall", 10000);
        await eventuallyLanded();
        await sleep(1500);
        arena.bot.removeListener("health", onHealth);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        const report = arena.body.reflexes.fall.reportsTotal > reports ? arena.body.reflexes.fall.reports[arena.body.reflexes.fall.reports.length - 1] : null;
        return { height: 23, healthBefore: before, lowest, died: false, caught: lowest >= before - 0.01, report, bucketAfter: inventoryCount(arena.bot, "water_bucket") > 0 ? "water_bucket" : "bucket" };
      })();
      falls.push(second);
    }
    const s = { label: "twice in a row", falls };
    console.log(`FALLSERIES ${JSON.stringify(summary(s))}`);
    assert.ok(all(s), JSON.stringify(summary(s)));
  });
});

describe("a stalled process", () => {
  for (const ms of [200, 500, 1000]) {
    test(`the bot's process held ${ms} ms when 6 blocks over the landing, 40 down: counted`, async () => {
      const s = await series(`stall ${ms} ms`, 10, { height: 40, during: stall(ms, 6) });
      assert.ok(s.falls.length === 10);
    });
  }
  test("the process held 1000 ms when 2 blocks over the landing, 40 down: counted", async () => {
    const s = await series("stall 1000 ms at 2", 10, { height: 40, during: stall(1000, 2) });
    assert.ok(s.falls.length === 10);
  });
});

