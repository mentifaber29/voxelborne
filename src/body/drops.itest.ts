// Server tests of phase 4j, part B: goTo from a tower's top with a full water bucket drops off the
// edge onto ground the fall reflex catches, and puts the water back; where it must not drop, it does
// not. The counted series of the same is drops.series.ts.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { canDrop, findDrops } from "./drops";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { END, NETHER, PAD, SKY, ensureIn, fillIn, inDim, kit, prepareSite, rebuildSite, releaseSites, towerGoTo, useArena } from "./testing/falls";
import { eventually } from "./testing/helpers";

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

describe("goTo and planned drops", () => {
  test("from a 20-high tower's top with a full water bucket: a drop off the edge, caught, the water back in the bucket", async (t) => {
    const run = await towerGoTo("end stone, 20", { height: 20, goalDx: 4 }, go);
    const said = JSON.stringify({ ...run, report: run.report?.detail });
    t.diagnostic(said);
    // Before 4j: down the tower block by block (the pathfinder drops 4 at most), 15 s or more.
    assert.ok(run.dropped, said);
    assert.ok(run.caught && run.report?.refilled, said);
    assert.equal(run.bucketAfter, "water_bucket", said);
    assert.ok(run.landed.y < 1.5 && run.lost < 1, said);
    assert.ok(run.seconds < 10, said);
  });

  test("with a breath cloud on the ground where the drop toward the goal would land: no drop into it", async (t) => {
    const run = await towerGoTo("a cloud below, 20", {
      height: 20,
      goalDx: 4,
      beforeGo: async (site) => {
        await inDim(site.dim, `summon minecraft:area_effect_cloud ${site.x + 2.5} ${site.top} ${site.z + 0.5} {Radius:3.0f,Duration:600,RadiusPerTick:0.00667f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "area_effect_cloud"), "the cloud at the client", 5000);
      }
    }, go);
    const said = JSON.stringify({ ...run, report: run.report?.detail });
    t.diagnostic(said);
    // Before: the drop east, onto the cloud, and the breath's hits after the landing.
    assert.ok(run.lost < 1, said);
  });

  test("from a tower at a pad's edge with nothing beyond it: no landing at the edge (4k)", async (t) => {
    const run = await towerGoTo("at an edge, 10", {
      height: 10,
      goalDx: 0,
      goalDz: -4,
      // The pad, its floor and its wall gone east of the tower's column: that column is the edge.
      around: async (site) => {
        await fillIn(site.dim, { x: site.x + 1, y: site.top - 2, z: site.z - PAD - 1 }, { x: site.x + PAD + 1, y: site.top + 30, z: site.z + PAD + 1 }, "minecraft:air");
      }
    }, go);
    const said = JSON.stringify({ ...run, report: run.report?.detail });
    t.diagnostic(said);
    // Before 4k: the drop north, onto the edge column, the void a step east of the landing.
    const at = /onto \w+ at \((-?\d+), (-?\d+), (-?\d+)\)/.exec(run.report?.detail ?? "");
    assert.ok(!run.dropped || (at && Number(at[1]) < SKY.x), `landed west of the edge column (x < ${SKY.x}): ${said}`);
    assert.ok(run.lost < 1 && run.landed.y > -1, said);
    // The pad, its floor and wall back for the tests after.
    await rebuildSite(SKY);
  });

  test("from a tower's top beside ground at the same height: walked onto, not dropped from (4k)", async (t) => {
    const run = await towerGoTo("a ledge, 10", {
      height: 10,
      goalDx: 4,
      around: async (site) => {
        await fillIn(site.dim, { x: site.x - 5, y: site.top + 9, z: site.z - 2 }, { x: site.x - 1, y: site.top + 9, z: site.z + 2 }, "minecraft:end_stone");
      },
      timeoutMs: 60000
    }, go);
    const said = JSON.stringify({ ...run, report: run.report?.detail });
    t.diagnostic(said);
    // Before 4k: a drop off the east edge.
    assert.ok(!run.dropped, said);
  });

  test("without a water bucket: no drop, and no fall", async (t) => {
    const run = await towerGoTo("no bucket, 20", { height: 20, bucket: false, goalDx: 4, timeoutMs: 120000 }, go);
    const said = JSON.stringify({ ...run, report: run.report?.detail });
    t.diagnostic(said);
    assert.ok(!run.dropped && !run.report, said);
    assert.ok(run.lost < 1, said);
  });

  test("with the goal already within the goTo's range (say, to shoot from up there): no drop", async (t) => {
    const ranged = (target: { x: number; y?: number; z: number }, timeoutMs: number): Promise<unknown> => goTo(arena.body.context(), target, { timeoutMs, range: 6 });
    const run = await towerGoTo("in range, 20", { height: 20, goalDx: 4 }, ranged);
    const said = JSON.stringify({ ...run, report: run.report?.detail });
    t.diagnostic(said);
    assert.ok(!run.dropped && !run.report && run.landed.y > 19.5, said);
  });

  test("in the Nether, with a full water bucket: no drop (the water would not be placed)", async () => {
    await prepareSite(NETHER);
    await ensureIn(NETHER);
    await kit("hotbar");
    assert.equal(canDrop(arena.bot), false);
    const run = await towerGoTo("the Nether, 10", { site: NETHER, height: 10, pad: "minecraft:netherrack", tower: "minecraft:netherrack", goalDx: 4, timeoutMs: 60000 }, go);
    assert.ok(!run.dropped, JSON.stringify({ ...run, report: run.report?.detail }));
  });

  test("over the End's void, with a full water bucket: no drop", async () => {
    await prepareSite(END);
    await ensureIn(END);
    try {
      // A tower on the pad, the pad then taken away round its foot: under every edge the void.
      const run = await towerGoTo("the End's void, 10", {
        site: END,
        height: 10,
        goalDx: 4,
        around: async (site) => {
          await fillIn(site.dim, { x: site.x - PAD, y: site.top - 1, z: site.z - PAD }, { x: site.x + PAD, y: site.top - 1, z: site.z + PAD }, "minecraft:air");
          await fillIn(site.dim, { x: site.x - PAD - 1, y: site.top - 2, z: site.z - PAD - 1 }, { x: site.x + PAD + 1, y: site.top - 2, z: site.z + PAD + 1 }, "minecraft:air");
          await fillIn(site.dim, { x: site.x, y: site.top - 1, z: site.z }, { x: site.x, y: site.top - 1, z: site.z }, "minecraft:end_stone");
        },
        timeoutMs: 20000
      }, go);
      assert.ok(!run.dropped && run.lost < 1, JSON.stringify({ ...run, report: run.report?.detail }));
      assert.deepEqual(findDrops(arena.bot, () => 0), []);
    } finally {
      // The floor under the site again for later runs there.
      await fillIn(END.dim, { x: END.x - PAD - 1, y: END.top - 2, z: END.z - PAD - 1 }, { x: END.x + PAD + 1, y: END.top - 2, z: END.z + PAD + 1 }, "minecraft:barrier");
    }
  });
});
