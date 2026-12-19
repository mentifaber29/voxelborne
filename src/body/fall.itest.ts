// Server tests of the fall reflex (phase 4g): the main cases, each with a few falls. Every test
// but the ones where the reflex must do nothing fails with the reflex off. The counted series of
// every case is src/body/fall.series.ts.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { NETHER, SKY, allCaught, eventuallyLanded, fillIn, inDim, onPad, pillar, releaseSites, series, summary, useArena } from "./testing/falls";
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

describe("the fall reflex", () => {
  test("a fall of 23 that kills at full health: water on the landing block, no damage, the water back in the bucket", async () => {
    const s = await series("test: 23 onto flat ground", 3, { height: 23 });
    assert.ok(allCaught(s), JSON.stringify(summary(s)));
    assert.ok(s.falls.every((f) => f.report?.refilled && f.bucketAfter === "water_bucket"), JSON.stringify(summary(s)));
    assert.match(s.falls[0].report?.detail ?? "", /fell 2\d(\.\d)? blocks onto stone .*water placed \d+ ticks before the landing; health 20 -> 20; the water is back in the bucket/);
  });

  test("40 down with the bucket in the main inventory: taken into the hand during the fall, caught", async () => {
    const s = await series("test: 40, bucket in inventory", 2, { height: 40, bucket: "inventory" });
    assert.ok(allCaught(s), JSON.stringify(summary(s)));
  });

  test("onto a one-block pillar's top 23 down: caught on the pillar, not knocked off it by the water", async () => {
    const s = await series("test: pillar top", 2, { height: 23, landing: pillar(10) });
    assert.ok(allCaught(s), JSON.stringify(summary(s)));
    for (const f of s.falls) assert.ok((f.report?.landedAt.y ?? 0) >= SKY.top + 10, `stayed on the pillar: ${JSON.stringify(f.report?.landedAt)}`);
  });

  test("onto a bottom slab 23 down: the water goes into the slab, caught", async () => {
    const s = await series("test: bottom slab", 2, { height: 23, landing: onPad("minecraft:stone_slab[type=bottom]", 0.5) });
    assert.ok(allCaught(s), JSON.stringify(summary(s)));
  });

  test("a program whose bridge goes from under it 23 up: the program is cut, told why, and the fall caught", async () => {
    // A goTo alone ends "ok" the moment the bridge goes (mineflayer-pathfinder resolves goto on an
    // empty path, which a bot in the air gets), before the fall is taken over: the wait after it is
    // what the reflex cuts here.
    type Outcome = { status: string; error?: { message: string }; events: Array<{ type: string; name?: string; detail?: string }> };
    const box: { result: Outcome | null } = { result: null };
    const s = await series("test: goTo, bridge gone", 2, {
      height: 23,
      bucket: "hotbar",
      start: async (site, surface, height) => {
        const y = surface + height - 1;
        await fillIn(site.dim, { x: site.x - 3, y, z: site.z }, { x: site.x + 3, y, z: site.z }, "minecraft:stone");
        await inDim(site.dim, `tp {bot} ${site.x - 2.5} ${y + 1} ${site.z + 0.5}`);
        await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - (y + 1)) < 0.1, "on the bridge", 10000);
        const program = arena.body.runProgram(`await mc.goTo({ x: ${site.x + 3}, y: ${y + 1}, z: ${site.z} }, { range: 0 }); await mc.wait(8000);`, { timeoutMs: 30000 });
        void program.then((r) => {
          box.result = r as unknown as Outcome;
        });
        await sleep(700);
        await fillIn(site.dim, { x: site.x - 3, y, z: site.z }, { x: site.x + 3, y, z: site.z }, "minecraft:air");
      }
    });
    await eventually(() => box.result !== null, "the program's result", 10000);
    assert.ok(allCaught(s), JSON.stringify(summary(s)));
    const r = box.result as Outcome;
    assert.equal(r.status, "interrupted", JSON.stringify({ status: r.status, error: r.error, ms: (r as unknown as { durationMs?: number }).durationMs, at: (r as unknown as { observation?: { position?: unknown } }).observation?.position, logs: (r as unknown as { logs?: unknown }).logs, reflexes: r.events.filter((e) => e.type === "reflex") }));
    assert.match(r.error?.message ?? "", /reflex break_fall: falling/);
    assert.ok(r.events.some((e) => e.type === "reflex" && e.name === "break_fall" && /health 20 -> 20/.test(e.detail ?? "")), JSON.stringify(r.events));
  });

  test("twice in a row: the second fall right after the first is caught too", async () => {
    const first = await series("test: first of two", 1, { height: 23 });
    arena.body.reflexes.start();
    const before = arena.bot.health;
    let lowest = before;
    const onHealth = (): void => {
      lowest = Math.min(lowest, arena.bot.health);
    };
    arena.bot.on("health", onHealth);
    try {
      await inDim(SKY.dim, `tp {bot} ${SKY.x + 0.5} ${SKY.top + 23} ${SKY.z + 0.5}`);
      await eventually(() => !arena.bot.entity.onGround, "the second fall", 10000);
      await eventuallyLanded();
      await sleep(1500);
    } finally {
      arena.bot.removeListener("health", onHealth);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    assert.ok(allCaught(first), JSON.stringify(summary(first)));
    assert.equal(lowest, before, `the second fall cost ${before - lowest}`);
    assert.equal(inventoryCount(arena.bot, "water_bucket"), 1);
  });

  test("in the Nether the reflex leaves the bucket alone: water would evaporate", async () => {
    const s = await series("test: the Nether", 1, { site: NETHER, height: 10 });
    assert.ok(s.falls.every((f) => f.report === null && f.bucketAfter === "water_bucket"), JSON.stringify(summary(s)));
    assert.ok(s.falls.every((f) => f.healthBefore - f.lowest >= 6), "the fall hurt as without the reflex");
  });

  test("onto leaves with nothing beside them it does not try: the water would go into them, below their top", async () => {
    // 10 down: survived, so the bucket is still there to look at.
    const s = await series("test: leaves", 1, { height: 10, landing: onPad("minecraft:oak_leaves[persistent=true]") });
    assert.ok(s.falls.every((f) => f.report === null && f.bucketAfter === "water_bucket"), JSON.stringify(summary(s)));
  });
});
