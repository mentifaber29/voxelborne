// The counted series of planned drops (phase 4j, part B): goTo from tower tops of 10, 20, 30 and 60
// with a full water bucket, onto end stone, stone and bars with a block beside, each fall caught and
// the water back; and where it must not drop. Each series prints one line "DROPSERIES {...}". Not a
// server test: run it on one server of the pool with npx tsx --test src/body/drops.series.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { canDrop, findDrops } from "./drops";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { END, NETHER, PAD, SKY, ensureIn, fillIn, kit, prepareSite, releaseSites, towerGoTo, useArena, type TowerCase, type TowerRun } from "./testing/falls";

let arena: Arena;

before(async () => {
  arena = await openArena("DropTestBot");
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

const go = (target: { x: number; y?: number; z: number }, timeoutMs: number): Promise<unknown> => goTo(arena.body.context(), target, { timeoutMs });

async function series(label: string, n: number, c: TowerCase): Promise<TowerRun[]> {
  const runs: TowerRun[] = [];
  for (let i = 0; i < n; i++) runs.push(await towerGoTo(label, c, go));
  const line = {
    label,
    n,
    dropped: runs.filter((r) => r.dropped).length,
    caught: runs.filter((r) => r.caught).length,
    refilled: runs.filter((r) => r.report?.refilled).length,
    lost: runs.map((r) => r.lost),
    seconds: runs.map((r) => r.seconds),
    landed: runs.map((r) => r.landed),
    errors: [...new Set(runs.flatMap((r) => (r.error ? [r.error.slice(0, 120)] : [])))],
    notes: [...new Set(runs.flatMap((r) => (r.report && !r.caught ? [r.report.detail] : [])))]
  };
  console.log(`DROPSERIES ${JSON.stringify(line)}`);
  return runs;
}

/** A ring of iron bars round the tower's foot, three wide, with a stone beside the cell over the bars east of it when `beside`. */
const barsAround = (beside: boolean) => async (site: typeof SKY): Promise<void> => {
  await fillIn(site.dim, { x: site.x - 3, y: site.top, z: site.z - 3 }, { x: site.x + 3, y: site.top, z: site.z + 3 }, "minecraft:iron_bars");
  await fillIn(site.dim, { x: site.x, y: site.top, z: site.z }, { x: site.x, y: site.top, z: site.z }, "minecraft:end_stone");
  if (beside) await fillIn(site.dim, { x: site.x + 2, y: site.top + 1, z: site.z }, { x: site.x + 2, y: site.top + 1, z: site.z }, "minecraft:stone");
};

describe("goTo from a tower's top with a full water bucket", () => {
  for (const [height, n] of [[10, 5], [20, 5], [30, 5], [60, 3]] as const) {
    test(`from ${height} onto end stone: ${n} goTos, each a drop caught and the water back`, async () => {
      const runs = await series(`end stone, ${height}`, n, { height });
      assert.ok(runs.every((r) => r.dropped && r.caught && r.report?.refilled), JSON.stringify(runs.map((r) => ({ ...r, report: r.report?.detail }))));
    });
  }
  test("from 20 onto stone", async () => {
    const runs = await series("stone, 20", 3, { height: 20, tower: "minecraft:stone", pad: "minecraft:stone" });
    assert.ok(runs.every((r) => r.dropped && r.caught), JSON.stringify(runs.map((r) => r.report?.detail)));
  });
  test("from 20 beside a cage: onto bars, with a full block beside the cell over them", async () => {
    const runs = await series("bars with a block beside, 20", 3, { height: 20, around: barsAround(true) });
    assert.ok(runs.every((r) => r.dropped && r.caught), JSON.stringify(runs.map((r) => r.report?.detail)));
  });
});

describe("the time a drop saves", () => {
  // The goal on the pad with its height: the way down without the bucket is the pathfinder's own.
  test("from 20 to a spot on the ground 4 east: with the bucket and without", async () => {
    const dropped = await series("to the ground, bucket, 20", 3, { height: 20, goalY: true });
    const walked = await series("to the ground, no bucket, 20", 3, { height: 20, goalY: true, bucket: false, timeoutMs: 120000 });
    assert.ok(dropped.every((r) => r.dropped && r.caught), JSON.stringify(dropped.map((r) => r.report?.detail)));
    assert.ok(walked.every((r) => !r.dropped), JSON.stringify(walked));
  });
});

describe("where goTo must not drop", () => {
  test("without a water bucket: down the way the pathfinder knows, no fall", async () => {
    const runs = await series("no bucket, 20", 2, { height: 20, bucket: false, timeoutMs: 120000 });
    assert.ok(runs.every((r) => !r.dropped && r.lost < 1), JSON.stringify(runs));
  });
  test("bars with nothing beside all round the foot: no drop", async () => {
    await prepareSite(SKY);
    await ensureIn(SKY);
    const runs = await series("bars, nothing beside, 20", 2, { height: 20, around: barsAround(false), timeoutMs: 60000 });
    assert.ok(runs.every((r) => !r.dropped), JSON.stringify(runs));
  });
  test("the Nether: no drop (water evaporates there)", async () => {
    await prepareSite(NETHER);
    await ensureIn(NETHER);
    await kit("hotbar");
    assert.equal(canDrop(arena.bot), false);
    const runs = await series("the Nether, 10", 1, { site: NETHER, height: 10, pad: "minecraft:netherrack", tower: "minecraft:netherrack", timeoutMs: 60000 });
    assert.ok(runs.every((r) => !r.dropped), JSON.stringify(runs));
  });
  test("over the End's void: no drop", async () => {
    await prepareSite(END);
    await ensureIn(END);
    // A tower on the pad, the pad then taken away round its foot: under every edge the void.
    const runs = await series("the End's void, 10", 1, {
      site: END,
      height: 10,
      around: async (site) => {
        await fillIn(site.dim, { x: site.x - PAD, y: site.top - 1, z: site.z - PAD }, { x: site.x + PAD, y: site.top - 1, z: site.z + PAD }, "minecraft:air");
        await fillIn(site.dim, { x: site.x - PAD - 1, y: site.top - 2, z: site.z - PAD - 1 }, { x: site.x + PAD + 1, y: site.top - 2, z: site.z + PAD + 1 }, "minecraft:air");
        await fillIn(site.dim, { x: site.x, y: site.top - 1, z: site.z }, { x: site.x, y: site.top - 1, z: site.z }, "minecraft:end_stone");
      },
      timeoutMs: 20000
    });
    assert.ok(runs.every((r) => !r.dropped && r.lost < 1), JSON.stringify(runs));
    assert.deepEqual(findDrops(arena.bot, () => 0), []);
    // The floor under the site again for later runs there.
    await fillIn(END.dim, { x: END.x - PAD - 1, y: END.top - 2, z: END.z - PAD - 1 }, { x: END.x + PAD + 1, y: END.top - 2, z: END.z + PAD + 1 }, "minecraft:barrier");
  });
});
