// w18 (the owner, 2026-11-30, the village's town hall): no tower from a half slab, on a server.
// MrBob's build stood on the slabs of the hall's platform and asked for its column there: three jumps, three places
// refused, and the same at the next slab (pillar.ts lowBlockUnderFeet). Measured with the rule off and on:
// mc.pillar from a bottom slab, and a post over a floor of slabs whose top only a column reaches.
//   npx tsx tools/coordinator/lockrun.ts <server> slab -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/slabFoot.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { pillarKnobs } from "../body/pillar";
import { assertBuilt, cells, giveFor, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const SLAB = "birch_slab[type=bottom,waterlogged=false]";

before(async () => {
  site = await openSite("SlabBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});
afterEach(() => {
  pillarKnobs.lowBlockRule = true;
});

const pillarUp = async (): Promise<{ said: string; ms: number; rose: number }> => {
  const y = site.bot.entity.position.y;
  const began = Date.now();
  const out = await site.body.runProgram(`try { const r = await mc.pillar(2); return "placed " + r.placed; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 40_000 });
  return { said: String(out.value), ms: Date.now() - began, rose: site.bot.entity.position.y - y };
};

test("mc.pillar from a bottom slab: refused at once with the reason; from the full block beside it, up", async (t) => {
  const slab = site.at(3, 0, 0);
  const onto = async (): Promise<void> => {
    await site.cmd(`setblock ${slab.x} ${slab.y} ${slab.z} minecraft:${SLAB}`);
    await site.cmd(`tp {bot} ${slab.x + 0.5} ${slab.y + 0.5} ${slab.z + 0.5} 0 0`);
    await sleep(1200);
    assert.ok(Math.abs(site.bot.entity.position.y - (slab.y + 0.5)) < 0.05, "the bot stands on the slab");
  };
  await site.give({ dirt: 8 });
  // The line before: three jumps, each place refused, nothing gained.
  pillarKnobs.lowBlockRule = false;
  await onto();
  const before = await pillarUp();
  pillarKnobs.lowBlockRule = true;
  await onto();
  const now = await pillarUp();
  // And from a full block (the site's floor, beside the slab) as ever.
  await site.cmd(`tp {bot} ${slab.x + 2.5} ${slab.y} ${slab.z + 0.5} 0 0`);
  await sleep(1200);
  const full = await pillarUp();
  t.diagnostic(`before: ${before.ms} ms, rose ${before.rose.toFixed(2)}: ${before.said.slice(0, 150)}`);
  t.diagnostic(`now: ${now.ms} ms, rose ${now.rose.toFixed(2)}: ${now.said.slice(0, 260)}`);
  t.diagnostic(`full block: ${full.ms} ms, rose ${full.rose.toFixed(2)}: ${full.said}`);
  assert.doesNotMatch(before.said, /^placed/, "the old line got no block under the feet either");
  assert.match(now.said, /^cannot_place: no pillar up from here: the feet are on birch_slab at .*lower than a full block.*step onto a full block beside it/);
  assert.ok(now.ms < 1500, `refused without a jump (${now.ms} ms)`);
  assert.ok(Math.abs(now.rose) < 0.05);
  assert.equal(full.said, "placed 2");
  assert.ok(full.rose > 1.9);
});

for (const rule of [false, true]) {
  test(`a post eight high over a floor of slabs, the rule ${rule ? "on: its column stands on no slab, and the post is built" : "off (the line before): measured"}`, async (t) => {
    // The floor is there already (the hall's platform was built layers before): slabs seven by seven round the post.
    const map: Record<string, string> = {};
    for (let x = 0; x < 7; x++) for (let z = 0; z < 7; z++) if (x !== 3 || z !== 3) map[`${x},0,${z}`] = SLAB;
    for (let y = 0; y < 8; y++) map[`3,${y},3`] = "cobblestone";
    const structure = cells({ x: 7, y: 8, z: 7 }, map);
    const origin = site.at(4, 0, -3);
    await site.paste(structure, origin, (state) => state.name.endsWith("_slab"));
    await giveFor(site, structure, origin, { dirt: 32 });
    pillarKnobs.lowBlockRule = rule;
    const run = await runBuild(site, structure, origin, { timeoutMs: 6 * 60_000, reflexes: false });
    const failed = run.events.filter((e) => e.type === "climb_failed");
    const climbs = run.events.filter((e) => e.type === "climb" || e.type === "mount");
    const post = [0, 1, 2, 3, 4, 5, 6, 7].filter((y) => site.bot.blockAt(new Vec3(origin.x + 3, origin.y + y, origin.z + 3))?.name === "cobblestone").length;
    t.diagnostic(`rule ${rule ? "on" : "off"}: post ${post} of 8, columns ${climbs.length} (bases ${climbs.map((e) => String(e.base)).join(" | ")}), failed climbs ${failed.length}${failed[0] ? `: ${String(failed[0].why).slice(0, 200)}` : ""}`);
    if (!rule) return;
    assert.equal(failed.length, 0, "no column asked for where none can stand");
    for (const e of climbs) {
      const [x, y, z] = String(e.base).split(",").map(Number);
      const under = site.bot.blockAt(new Vec3(x, y - 1, z));
      // Its own column's top (a helper block) or the ground: never a slab.
      assert.doesNotMatch(under?.name ?? "", /_slab$/, `a column's foot on ${under?.name} at ${String(e.base)}`);
    }
    assertBuilt(site, structure, origin, run);
  });
}
