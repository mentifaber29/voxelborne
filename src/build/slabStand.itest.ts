// w20 (the village's town hall, 2026-11-30): a bottom slab is ground to work from, on a server.
// The hall's lectern: a fence post on a platform of slabs, an upside-down stair on it that faces north, the hall's
// wall right behind the platform. The stair is set looking north, so from behind the lectern: from the slabs. No spot
// was taken there ("no spot to stand on"), and the plan took a block south of the stair for one to click against,
// which a player looking north has at his back (src/build/placing.ts). Measured with the slab spots off and on.
//   npx tsx tools/coordinator/lockrun.ts <server> slabstand -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/slabStand.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { buildHandsKnobs } from "../body/buildHands";
import { assertBuilt, assertClickedAsAPlayer, cells, giveFor, helpersLeft, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("LecternBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});
afterEach(() => {
  buildHandsKnobs.lowStands = true;
});

for (const low of [false, true]) {
  test(`the lectern's stair, upside down and facing north, over a platform of slabs before a wall: slab spots ${low ? "on, the stair set by look and click from the platform" : "off (the line before), measured"}`, async (t) => {
    buildHandsKnobs.lowStands = low;
    const map: Record<string, string> = {};
    // The platform, three rows of slabs; the wall behind it (south), five high; the post; the stair on it.
    for (let x = 0; x < 7; x++) for (let z = 0; z < 3; z++) map[`${x},0,${z}`] = "birch_slab[type=bottom,waterlogged=false]";
    for (let x = 0; x < 7; x++) for (let y = 0; y < 5; y++) map[`${x},${y},3`] = "cobblestone";
    map["3,1,1"] = "birch_fence[east=false,north=false,south=false,waterlogged=false,west=false]";
    map["3,2,1"] = "birch_stairs[facing=north,half=top,shape=straight,waterlogged=false]";
    const structure = cells({ x: 7, y: 5, z: 4 }, map);
    const origin = site.at(-3, 0, 4);
    await site.paste(structure, origin, (state) => !state.name.endsWith("_stairs"));
    // The bot's world has the pasted blocks a moment later.
    await new Promise((r) => setTimeout(r, 1000));
    await giveFor(site, structure, origin, { dirt: 16 });
    const run = await runBuild(site, structure, origin, { directional: true, reflexes: false, timeoutMs: 4 * 60_000 });
    const stair = site.bot.blockAt(site.bot.entity.position.clone().set(origin.x + 3, origin.y + 2, origin.z + 1));
    const stands = run.events.filter((e) => e.type === "stand").map((e) => String(e.feet));
    const left = helpersLeft(site, structure, origin);
    t.diagnostic(`slab spots ${low ? "on" : "off"}: ${Math.round(run.report.seconds)} s, the stair ${stair?.name}${stair?.name?.endsWith("_stairs") ? ` ${JSON.stringify(stair.getProperties())}` : ""}; spots ${stands.join(" | ") || "none"}; helpers left ${left.length}; ${run.report.failures.map((f) => f.why).join("; ").slice(0, 300)}`);
    if (!low) return;
    assertBuilt(site, structure, origin, run);
    assertClickedAsAPlayer(run);
    assert.equal(left.length, 0, "its helper blocks are taken down again");
  });
}
