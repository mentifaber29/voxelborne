// ct53 (the beach village, 2026-12-08): no helper goes up for a floating block that is not carried, on a server. A
// builder short of planks, stairs and panes set two dirt under each floating cell of a house, was told "no oak_planks
// carried" and dug them again, pass after pass (src/build/execute.ts `supported`). Here: a wall of stone bricks the
// bot carries, and a row of planks in the air beside it that it does not; then the planks given, and the build again.
//   npm run test:file -- src/build/floatingLack53.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { worldOf } from "../body/buildHands";
import { diffStructure } from "./diff";
import { describeBuild } from "./execute";
import { KIT, assertDown, assertTidy, cells, data, helpersLeft, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("LackBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});

test("floating planks that are not carried: the wall is built, no helper is set for them, and one pass ends it; with the planks, the helpers go up and come down", async (t) => {
  const map: Record<string, string> = {};
  for (let y = 0; y < 2; y++) for (let z = 0; z < 3; z++) map[`0,${y},${z}`] = "stone_bricks";
  // Three above the ground and two off the wall: nothing holds them.
  for (let x = 3; x <= 5; x++) map[`${x},3,1`] = "oak_planks";
  const structure = cells({ x: 6, y: 4, z: 3 }, map);
  const origin = site.at(3, 0, 2);
  await site.give({ ...KIT, stone_bricks: 8, dirt: 32 });
  const first = await runBuild(site, structure, origin, { directional: true, timeoutMs: 5 * 60_000 });
  const dirtSet = first.events.filter((e) => e.type === "click" && e.item === "dirt").length;
  t.diagnostic(`without the planks: ${describeBuild(first.report).replace(/\n/g, " | ")}; dirt set ${dirtSet}`);
  assert.equal(first.report.placed, 6, "the wall");
  assert.deepEqual([first.report.helpers.placed, dirtSet], [0, 0], "no helper for a block that is not there");
  assert.equal(first.events.filter((e) => e.type === "dig").length, 0, "and nothing to take down");
  assert.equal(new Set(first.report.failures.filter((f) => /^no oak_planks carried/.test(f.why)).map((f) => f.pos.x)).size, 3, describeBuild(first.report));
  assert.ok(first.report.passes <= 2, `${first.report.passes} passes`);
  assert.equal(diffStructure(structure, origin, worldOf(site.bot), data).counts.place, 3);
  assert.deepEqual(helpersLeft(site, structure, origin), []);
  // The planks brought, the package taken again.
  // (A crafting table with them: without one the hands keep the last 4 planks' worth of wood for it, 19g4.)
  await site.give({ oak_planks: 4, crafting_table: 1 });
  const again = await runBuild(site, structure, origin, { directional: true, timeoutMs: 5 * 60_000 });
  t.diagnostic(`with them: ${describeBuild(again.report).replace(/\n/g, " | ")}`);
  assertTidy(site, structure, origin, again);
  assertDown(site, structure, origin);
  assert.ok(again.report.helpers.placed >= 2, "a line of helpers to the first plank");
});
