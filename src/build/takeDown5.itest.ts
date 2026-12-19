// site5 (docs/phases/site5.md), on a server: an agent's own hut, built and then taken down with build_take_down, every block
// it set dug as a player, its box and ground free again and its plan gone; a hut begun and stopped, taken down the same way;
// and while it stands mc.mine is refused in words that name build_take_down. Needs a test server
// (npm run test:file -- src/build/takeDown5.itest.ts).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, test } from "node:test";
import { guardedAt, keepClearFrom, keptBy, keptSites } from "../body/keepClear";
import { TraceWriter, timestampForPath } from "../eval/trace";
import { BuildTools, takeDownStructure } from "./agentTools";
import { diffStructure } from "./diff";
import { StructureLibrary } from "./library";
import { plansOf } from "./ownPlans";
import { worldOf } from "../body/buildHands";
import { KIT, data, helpersLeft } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
const owner = (): string => `build:${site.bot.username}`;

before(async () => {
  site = await openSite("TakeDownBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});
afterEach(() => {
  for (const { owner: o } of keptSites()) keepClearFrom(o, []);
});

let runs = 0;
const tools = (): BuildTools => {
  const trace = new TraceWriter(path.resolve(__dirname, "..", "..", "runs", `${timestampForPath()}_take-down-itest_s${process.env.MC_SERVER ?? "1"}-${process.pid}-${++runs}.jsonl`));
  console.log(`trace: ${trace.filePath}`);
  return new BuildTools({ body: site.body, data, library, log: (e) => trace.write(String(e.type), e) });
};

/** The cells of the hut its take-down digs that still hold a block: none once it is down. */
const standing = (origin: { x: number; y: number; z: number }): number => diffStructure(takeDownStructure(library.get("hut")!.structure), origin, worldOf(site.bot), data).cells.length;

async function waitFor(t: BuildTools): Promise<string> {
  let status = "";
  for (let i = 0; i < 12 && t.running; i++) status = await t.execute("wait_build", { seconds: 60 });
  return status;
}

describe("site5: build_take_down", () => {
  test("a hut built, refused to mc.mine, then taken down: every block it set dug, its box and ground free, its plan gone", async () => {
    // A few planks more than the hut's 26: 19g4 keeps the wood of a crafting table back.
    await site.give({ ...KIT, cobblestone: 48, oak_planks: 32, oak_door: 1, glass_pane: 2, torch: 1, dirt: 16, diamond_axe: 1 });
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      const t = tools();
      const origin = site.at(2, 0, 2);
      await t.execute("build_structure", { structure: "hut", x: origin.x, y: origin.y, z: origin.z });
      const built = await waitFor(t);
      console.log(built);
      assert.match(built, /built, every block as wanted/);
      assert.equal(plansOf(owner()).length, 1);
      const wall = { x: origin.x, y: origin.y + 1, z: origin.z };
      assert.equal(guardedAt(wall), "hut");
      const refused = await site.body.runProgram(`return await mc.mine({ x: ${wall.x}, y: ${wall.y}, z: ${wall.z} });`, { timeoutMs: 30_000 });
      console.log(JSON.stringify(refused.error));
      assert.match(JSON.stringify(refused.error), /an agent built: .*build_take_down/);
      const started = await t.execute("build_take_down", { structure: "hut", x: null, y: null, z: null });
      console.log(started);
      assert.match(started, /^Started taking down hut/);
      const down = await waitFor(t);
      console.log(down);
      assert.match(down, /taken down in .*its box and ground are free again/);
      assert.equal(standing(origin), 0, "nothing of the hut stands");
      assert.deepEqual(helpersLeft(site, library.get("hut")!.structure, origin), []);
      assert.deepEqual(keptBy(owner()), [], "its ground and box let go");
      assert.equal(guardedAt(wall), null);
      assert.deepEqual(plansOf(owner()), [], "its plan dropped");
    } finally {
      site.body.reflexes.stop();
      quiet();
    }
  });

  test("a hut begun and stopped, taken down the same way", async () => {
    await site.give({ ...KIT, cobblestone: 48, oak_planks: 32, oak_door: 1, glass_pane: 2, torch: 1, dirt: 16, diamond_axe: 1 });
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      const t = tools();
      const origin = site.at(-6, 0, 2);
      await t.execute("build_structure", { structure: "hut", x: origin.x, y: origin.y, z: origin.z });
      await t.execute("wait_build", { seconds: 12 });
      const stopped = await t.execute("build_stop", { reason: "the owner changed his mind" });
      console.log(stopped);
      const begun = standing(origin);
      assert.ok(begun > 0, "some of it stands");
      assert.equal(guardedAt({ x: origin.x, y: origin.y, z: origin.z }), "hut", "closed while begun");
      await t.execute("build_take_down", { structure: "hut", x: origin.x, y: origin.y, z: origin.z });
      const down = await waitFor(t);
      console.log(`${begun} cells stood; ${down}`);
      assert.match(down, /taken down/);
      assert.equal(standing(origin), 0);
      assert.deepEqual(keptBy(owner()), []);
    } finally {
      site.body.reflexes.stop();
      quiet();
    }
  });
});
