// w25 (the village's roads, 2026-11-30): a falling block over a hole gets ground under it first, on a server. The
// road's gravel had been taken and the ground under it dug out; the road's target names only what the road changed,
// so every pass said "gravel would fall once its helper went; nothing in the build holds it" (src/build/execute.ts
// bedUnder). Here: a strip of gravel to lay over a ditch one and two deep. Measured on pool server 1, 2026-12-01: built
// in 3 s, dirt under each cell of the strip and at the ditch's bottom, the gravel lying.
//   npx tsx tools/coordinator/lockrun.ts <server> bed -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/bedUnder.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { assertBuilt, cells, giveFor, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

before(async () => {
  site = await openSite("BedBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});

test("gravel to lay over a ditch: the ditch is filled with ground first, and the gravel lies", async (t) => {
  const origin = site.at(3, 0, 2);
  // The ditch under the strip: one deep under its first two cells, two deep under the third; stone under that.
  await site.cmd(`fill ${origin.x} ${origin.y - 3} ${origin.z} ${origin.x + 3} ${origin.y - 3} ${origin.z} minecraft:stone`);
  await site.cmd(`fill ${origin.x} ${origin.y - 2} ${origin.z} ${origin.x + 1} ${origin.y - 2} ${origin.z} minecraft:stone`);
  await site.cmd(`fill ${origin.x} ${origin.y - 1} ${origin.z} ${origin.x + 2} ${origin.y - 1} ${origin.z} minecraft:air`);
  await site.cmd(`setblock ${origin.x + 2} ${origin.y - 2} ${origin.z} minecraft:air`);
  await sleep(800);
  const structure = cells({ x: 4, y: 1, z: 1 }, { "0,0,0": "gravel", "1,0,0": "gravel", "2,0,0": "gravel", "3,0,0": "gravel" });
  await giveFor(site, structure, origin, { dirt: 16 });
  const run = await runBuild(site, structure, origin, { directional: true, reflexes: false, timeoutMs: 3 * 60_000 });
  const nameAt = (dx: number, dy: number): string | undefined => site.bot.blockAt(new Vec3(origin.x + dx, origin.y + dy, origin.z))?.name;
  t.diagnostic(`${Math.round(run.report.seconds)} s; the strip ${[0, 1, 2, 3].map((x) => nameAt(x, 0)).join(", ")}; under it ${[0, 1, 2, 3].map((x) => nameAt(x, -1)).join(", ")}; two under the third ${nameAt(2, -2)}; ${run.report.failures.map((f) => f.why).join("; ").slice(0, 200)}`);
  assertBuilt(site, structure, origin, run);
  for (const x of [0, 1, 2]) assert.notEqual(nameAt(x, -1), "air", "ground under the gravel");
  assert.notEqual(nameAt(2, -2), "air", "the deeper part filled from its bottom");
  assert.equal(run.report.helpers.left.length, 0);
});
