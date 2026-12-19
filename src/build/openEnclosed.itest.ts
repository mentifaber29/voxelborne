// w20 (the village's town hall, 2026-11-30): a cell of the build shut in on every side is opened from the ground
// beside the build, on a server. The hall's wall went up while its cobblestone ran short; one cell of its foot stayed
// open under the planks, the floor inside it, the bank's sand outside it, and every pass said "no spot to stand on"
// (buildHands.ts openEnclosed). Here: a wall three high on a plank floor, a heap of sand two high against it outside,
// one cell of the wall's foot missing. Measured with the rule off and on.
//   npx tsx tools/coordinator/lockrun.ts <server> enclosed -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/openEnclosed.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { buildHandsKnobs } from "../body/buildHands";
import { assertBuilt, assertClickedAsAPlayer, cells, giveFor, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

before(async () => {
  site = await openSite("FootBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});
afterEach(() => {
  buildHandsKnobs.openEnclosed = true;
});

for (const rule of [false, true]) {
  test(`a cell of a wall's foot shut in by the floor, the wall and the sand outside: the rule ${rule ? "on, the sand taken away, the block set, the ground put back" : "off (the line before), measured"}`, async (t) => {
    buildHandsKnobs.openEnclosed = rule;
    const map: Record<string, string> = {};
    for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++) map[`${x},0,${z}`] = "birch_planks";
    for (let x = 0; x < 5; x++) for (let y = 0; y < 3; y++) map[`${x},${y},3`] = "cobblestone";
    const full = cells({ x: 5, y: 3, z: 4 }, map);
    const { "2,0,3": _open, ...rest } = map;
    const origin = site.at(-2, 0, 3);
    await site.paste(cells({ x: 5, y: 3, z: 4 }, rest), origin, () => true);
    // The bank outside the wall: sand two high against it, no part of the build.
    await site.cmd(`fill ${origin.x} ${origin.y} ${origin.z + 4} ${origin.x + 4} ${origin.y + 1} ${origin.z + 4} minecraft:sand`);
    await sleep(500);
    await giveFor(site, full, origin, { dirt: 8 });
    const nameAt = (dx: number, dy: number, dz: number): string | undefined => site.bot.blockAt(new Vec3(origin.x + dx, origin.y + dy, origin.z + dz))?.name;
    assert.equal(nameAt(2, 0, 3), "air", "the cell is open");
    const run = await runBuild(site, full, origin, { directional: true, reflexes: false, timeoutMs: 4 * 60_000 });
    const opened = run.events.filter((e) => e.type === "open_enclosed");
    t.diagnostic(`rule ${rule ? "on" : "off"}: ${Math.round(run.report.seconds)} s, the cell ${nameAt(2, 0, 3)}, opened ${opened.map((e) => `${String(e.side)}: ${JSON.stringify(e.dig)}`).join("; ") || "nowhere"}, put back ${JSON.stringify(run.report.putBack ?? null)}, beside it now ${nameAt(2, 0, 4)} under ${nameAt(2, 1, 4)}; ${run.report.failures.map((f) => f.why).join("; ").slice(0, 240)}`);
    if (!rule) return;
    assertBuilt(site, full, origin, run);
    assertClickedAsAPlayer(run);
    assert.equal(opened.length, 1, "opened once");
    assert.notEqual(nameAt(2, 0, 4), "air", "the ground beside the wall is put back");
  });
}
