// ct47: a filled cauldron, built by hand and from afar.
//
// town4-s7 (2026-12-02): the smithy of Smiths' Lane had a water cauldron at (426, 66, -1054), its
// quench trough. The build knew the bill (a cauldron, water) and no way to place the block: a
// filled cauldron is no item's block. The place step failed ("no way to place water_cauldron with
// these properties is known"), the pour step set a water source into the cell (36 times over five
// takes of the package), and the package came back one cell short every time. With it open, the
// planner never read the ground for the district's five streets, and the site manager ended with
// 10 of 16 plots.
//
// A player sets the empty cauldron down and empties a bucket into it; so do the hands now
// (src/build/execute.ts, src/body/buildHands.ts, src/body/use.ts), and from afar the cell is set
// to the filled block (src/build/remoteHands.ts).
//
// Needs a running server:
//   npx tsx tools/coordinator/lockrun.ts 1 "ct47" -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/cauldron.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "../body/items";
import type { Vec3Like } from "../core/worldState";
import { remoteHands } from "./remoteHands";
import { assertBuilt, assertClickedAsAPlayer, cells, data, differences, giveFor, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("CauldronBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

const stateAt = (p: Vec3Like): string => {
  const b = site.bot.blockAt(new Vec3(p.x, p.y, p.z));
  const level = (b?.getProperties?.() as { level?: unknown } | undefined)?.level;
  return `${b?.name ?? "unloaded"}${level === undefined ? "" : `[level=${String(level)}]`}`;
};

describe("ct47: a filled cauldron", () => {
  test("by hand: the cauldron set down, the bucket emptied into it; water and lava", async () => {
    // A bench of cobblestone with the two troughs on it.
    const structure = cells({ x: 3, y: 2, z: 1 }, { "0,0,0": "cobblestone", "1,0,0": "cobblestone", "2,0,0": "cobblestone", "0,1,0": "water_cauldron[level=3]", "2,1,0": "lava_cauldron" });
    const origin = site.at(3, 0, 1);
    await giveFor(site, structure, origin, { lava_bucket: 1 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const run = await runBuild(site, structure, origin, { reflexes: false });
    assertBuilt(site, structure, origin, run);
    assert.equal(stateAt({ x: origin.x, y: origin.y + 1, z: origin.z }), "water_cauldron[level=3]", "full, as a bucket fills it");
    assert.equal(stateAt({ x: origin.x + 2, y: origin.y + 1, z: origin.z }), "lava_cauldron");
    assertClickedAsAPlayer(run);
    assert.equal(run.report.poured, 2);
    assert.equal(inventoryCount(site.bot, "bucket"), 2, "both buckets emptied, none lost");
    assert.equal(run.report.failures.length, 0, JSON.stringify(run.report.failures));
  });

  test("from afar, the cell as town4-s7 left it (a water source where the cauldron belongs): the filled cauldron stands", async () => {
    const map: Record<string, string> = {};
    for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) {
      map[`${x},0,${z}`] = "cobblestone";
      if (x !== 1 || z !== 1) map[`${x},1,${z}`] = "cobblestone";
    }
    // Written bare, as a drafter may: the game's own default is a third full, a bucket's fill is what a smith has.
    map["1,1,1"] = "water_cauldron";
    const structure = cells({ x: 3, y: 2, z: 3 }, map);
    const origin = site.at(6, 0, 6);
    // What stood there after the run: the rest of the smithy, and water in the trough's cell.
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 2} ${origin.y + 1} ${origin.z + 2} minecraft:cobblestone`);
    await site.cmd(`execute in minecraft:overworld run setblock ${origin.x + 1} ${origin.y + 1} ${origin.z + 1} minecraft:water`);
    await site.give({ cauldron: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(differences(site, structure, origin).length, 1, "one cell short, as the package was");
    const events: Array<Record<string, unknown>> = [];
    const hands = remoteHands(site.body.context(AbortSignal.timeout(5 * 60_000)), { data, send: (c) => site.cmd(c), radius: 40, log: (e) => events.push(e), settled: () => site.body.settled() });
    const run = await runBuild(site, structure, origin, { hands, reflexes: false });
    assert.deepEqual(differences(site, structure, origin), [], "every cell as wanted");
    assert.equal(stateAt({ x: origin.x + 1, y: origin.y + 1, z: origin.z + 1 }), "water_cauldron[level=3]");
    assert.equal(run.report.passes, 1, "done in one pass, not tried six times");
    assert.equal(run.report.failures.length, 0, JSON.stringify(run.report.failures));
    assert.equal(inventoryCount(site.bot, "cauldron"), 0, "the cauldron out of the inventory");
    assert.equal(events.filter((e) => e.type === "poured_remote" && e.into === undefined).length, 0, "no water source set into the cell");
  });
});
