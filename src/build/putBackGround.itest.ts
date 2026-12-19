// w19 (the owner, 2026-11-30, Kate before the town hall's entrance): ground the hands put back is ground again, on a
// server. A package's builds share one pair of hands. The first build's walk dug a dirt of the bank and the build put
// it back at its end; the next build's walk needed the same way, and the dirt was "the build's own": the dig refused,
// the same way planned again, 4,134 times in four minutes (buildHands.ts putBackCells).
// Here: a wall across the bot's way with two blocks of dirt in it, one block to place beyond it; then the same once
// more with the same hands, from before the wall again. Measured with the rule off and on.
//   npx tsx tools/coordinator/lockrun.ts <server> putback -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/putBackGround.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { buildHands, buildHandsKnobs } from "../body/buildHands";
import { cells, data, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

before(async () => {
  site = await openSite("PutBackBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});
afterEach(() => {
  buildHandsKnobs.putBackIsGround = true;
});

for (const rule of [false, true]) {
  test(`through the dirt in a wall, the dirt put back, and through it once more with the same hands: the rule ${rule ? "on, both blocks placed and the dirt back each time" : "off (the line before), measured"}`, async (t) => {
    buildHandsKnobs.putBackIsGround = rule;
    // A wall no hand digs across the bot's way, three high, with two blocks of dirt in it: round its ends is a walk
    // of thirty blocks (the hands' own reckoning finds it), through the dirt one of eight, which the walk takes.
    const lo = site.at(-3, 0, -8);
    const hi = site.at(-3, 2, 8);
    const west = site.at(-6, 0, 0);
    const exit = [site.at(-3, 0, 0), site.at(-3, 1, 0)];
    await site.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:barrier`);
    for (const c of exit) await site.cmd(`setblock ${c.x} ${c.y} ${c.z} minecraft:dirt`);
    const into = async (): Promise<void> => {
      await site.cmd(`tp {bot} ${west.x + 0.5} ${west.y} ${west.z + 0.5} -90 0`);
      await sleep(1500);
      assert.ok(Math.abs(site.bot.entity.position.x - (west.x + 0.5)) < 0.3, "the bot is west of the wall");
    };
    const nameAt = (p: { x: number; y: number; z: number }): string | undefined => site.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name;
    const dirt = (): number => exit.filter((c) => nameAt(c) === "dirt").length;

    await site.give({ cobblestone: 2, diamond_shovel: 1, dirt: 4 });
    const one = cells({ x: 1, y: 1, z: 1 }, { "0,0,0": "cobblestone" });
    const first = site.at(2, 0, 1);
    const second = site.at(2, 0, -1);
    const events: Array<Record<string, unknown>> = [];
    // One pair of hands for both builds, as a package's builds have (src/build/agentTools.ts).
    const stop = AbortSignal.timeout(6 * 60_000);
    const hands = buildHands(site.body.context(stop), {
      data,
      region: { min: { x: second.x, y: second.y, z: second.z }, max: { x: first.x, y: first.y, z: first.z } },
      settled: () => site.body.settled(),
      cleanup: () => site.body.context(AbortSignal.timeout(60_000)),
      log: (event) => {
        events.push(event);
      }
    });
    try {
      await into();
      const a = await runBuild(site, one, first, { hands, reflexes: false, timeoutMs: 2 * 60_000 });
      const afterFirst = { cobble: nameAt(first), dirt: dirt(), dug: events.filter((e) => e.type === "dug_on_the_way").length, back: events.filter((e) => e.type === "put_back").length };
      await into();
      const n = events.length;
      // The old line plans the refused way again until its walk gives up, spot after spot: a minute of it is measured.
      const b = await runBuild(site, one, second, { hands, reflexes: false, timeoutMs: rule ? 2 * 60_000 : 60_000 });
      const later = events.slice(n);
      const refused = later.filter((e) => e.type === "dig_refused_own").length;
      t.diagnostic(`rule ${rule ? "on" : "off"}: first build ${Math.round(a.report.seconds)} s, block ${afterFirst.cobble}, dug on the way ${afterFirst.dug}, put back ${afterFirst.back}, dirt in the way out ${afterFirst.dirt} of 2`);
      t.diagnostic(`second build ${Math.round(b.report.seconds)} s${b.report.stopped ? ` (stopped: ${b.report.stopped})` : ""}: block ${nameAt(second)}, digs refused ${refused}, dug on the way ${later.filter((e) => e.type === "dug_on_the_way").length}, put back ${later.filter((e) => e.type === "put_back").length}, dirt in the way out ${dirt()} of 2`);
      assert.equal(afterFirst.cobble, "cobblestone", "the first block is placed");
      assert.equal(afterFirst.dirt, 2, "and the way out is filled again");
      if (!rule) return;
      assert.equal(refused, 0, "no dig of the ground it put back is refused");
      assert.equal(nameAt(second), "cobblestone", "the second block is placed");
      assert.equal(dirt(), 2, "and the way out is filled once more");
    } finally {
      hands.release();
    }
  });
}
