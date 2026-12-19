// shaft1 (the beach village, 2026-12-08; docs/phases/shaft1.md): a builder in a flooded pit gets out and builds, on a
// server. Leo's builder stood in the water of a pit its own walk had dug, 6.5 minutes long: every spot of its build was
// on the land, the hands only swam to their spots ("cannot swim there: no way through the water to there", 85 times),
// and he drowned there. Here: a block of stone on the site, a shaft one across in it with water 4 deep and three of air
// over it, the bot at its floor, three stone bricks to set on the land beside. With the hands' knob off (the line of
// before) and on. From a shaft one across the hands find no spot to stand on at all (Leo's pit was wider: spots found,
// none reached); the way out is asked for in both places.
//   npm run test:file -- src/build/floodedPitHands.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { buildHandsKnobs } from "../body/buildHands";
import { boxInWater } from "../body/swim";
import { describeBuild } from "./execute";
import { KIT, cells, runBuild, type Run } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("PitHandsBot");
});
after(async () => {
  buildHandsKnobs.outOfWater = true;
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});

const structure = cells({ x: 3, y: 1, z: 1 }, { "0,0,0": "stone_bricks", "1,0,0": "stone_bricks", "2,0,0": "stone_bricks" });

/** The block of stone (its top 7 over the floor), the shaft at (4, 0) in it, the bot at the shaft's floor with its kit. */
async function intoThePit(): Promise<void> {
  const bot = site.bot;
  const run = (c: string): Promise<string> => site.cmd(`execute in minecraft:overworld run ${c}`);
  const a = site.at(-6, 0, -6);
  const b = site.at(6, 7, 6);
  await run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:stone`);
  const pit = site.at(4, 0, 0);
  await run(`fill ${pit.x} ${pit.y + 1} ${pit.z} ${pit.x} ${pit.y + 4} ${pit.z} minecraft:water`);
  await run(`fill ${pit.x} ${pit.y + 5} ${pit.z} ${pit.x} ${pit.y + 7} ${pit.z} minecraft:air`);
  await site.give({ ...KIT, stone_bricks: 4, dirt: 16 });
  await run(`tp {bot} ${pit.x + 0.5} ${pit.y + 1.1} ${pit.z + 0.5} 90 0`);
  const deadline = Date.now() + 15000;
  while (!(boxInWater((p) => bot.blockAt(p), bot.entity.position) && Math.abs(bot.entity.position.x - pit.x - 0.5) < 0.4 && bot.blockAt(new Vec3(pit.x - 3, pit.y + 7, pit.z))?.name === "stone")) {
    if (Date.now() > deadline) throw new Error("the bot is not in the pit's water");
    await new Promise((r) => setTimeout(r, 100));
  }
}

const count = (run: Run, type: string): number => run.events.filter((e) => e.type === type).length;

test("before shaft1 (the knob off): from the pit's water no spot on the land is reached, and nothing is built", async (t) => {
  buildHandsKnobs.outOfWater = false;
  await intoThePit();
  const run = await runBuild(site, structure, site.at(-3, 8, 0), { directional: true, timeoutMs: 3 * 60_000 });
  t.diagnostic(`off: ${describeBuild(run.report).replace(/\n/g, " | ")}; unreached ${count(run, "stand_unreached")}, at ${site.bot.entity.position}`);
  assert.equal(run.report.placed, 0);
  // From a shaft one across the hands find no spot at all (Leo's pit was wider: spots found, none reached).
  assert.ok(count(run, "no_spot") + count(run, "stand_unreached") >= 1);
  assert.equal(boxInWater((p) => site.bot.blockAt(p), site.bot.entity.position), true, "still in the pit's water");
});

test("shaft1: from the pit's water the builder gets out onto the land (a step dug into the shaft's wall) and sets its three blocks", async (t) => {
  buildHandsKnobs.outOfWater = true;
  await intoThePit();
  const run = await runBuild(site, structure, site.at(-3, 8, 0), { directional: true, timeoutMs: 5 * 60_000 });
  const outs = run.events.filter((e) => e.type === "out_of_water");
  t.diagnostic(`on: ${describeBuild(run.report).replace(/\n/g, " | ")}; out ${JSON.stringify(outs).slice(0, 600)}, at ${site.bot.entity.position}`);
  assert.equal(run.died, false);
  assert.ok(outs.some((e) => typeof e.out === "string"), JSON.stringify(outs).slice(0, 400));
  assert.equal(run.report.placed, 3, describeBuild(run.report));
  assert.equal(boxInWater((p) => site.bot.blockAt(p), site.bot.entity.position), false);
});
