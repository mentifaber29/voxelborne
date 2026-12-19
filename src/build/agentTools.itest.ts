// Round w3: the agent's build tools on the server, as the loop calls them: a structure of the
// library built in the background and waited for; the news once it ends; a program of the model
// pausing it; a stop that takes the helpers down; started again, going on from what stands; and
// missing materials said. Needs a running server (npm run servers:up -- 1).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { TraceWriter, timestampForPath } from "../eval/trace";
import { BuildTools } from "./agentTools";
import fs from "node:fs";
import { StructureLibrary } from "./library";
import { writeSchematic } from "./schematic";
import { KIT, assertDown, cells, data, differences, helpersLeft } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
const events: Array<Record<string, unknown>> = [];

before(async () => {
  site = await openSite("BuildToolBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
  events.length = 0;
});

let runs = 0;
const tools = (): BuildTools => {
  const trace = new TraceWriter(path.resolve(__dirname, "..", "..", "runs", `${timestampForPath()}_build-tools-itest_s${process.env.MC_SERVER ?? "1"}-${process.pid}-${++runs}.jsonl`));
  console.log(`trace: ${trace.filePath}`);
  return new BuildTools({
    body: site.body,
    data,
    library,
    log: (e) => {
      events.push(e);
      trace.write(String(e.type), e);
    }
  });
};

describe("the agent's build tools (w3)", () => {
  test("the hut, built in the background: started, waited for, the news once, every helper down", async () => {
    await site.give({ ...KIT, cobblestone: 48, oak_planks: 26, oak_door: 1, glass_pane: 2, torch: 1, dirt: 16 });
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      const t = tools();
      const origin = site.at(2, 0, 2);
      const started = await t.execute("build_structure", { structure: "hut", x: origin.x, y: origin.y, z: origin.z });
      console.log(started);
      assert.match(started, /^Started building hut \(5 east by 5 south, 4 high\)/);
      // 74 blocks, the door's upper half coming with the lower: 73 to place.
      assert.match(started, /To do: place 73\./);
      assert.match(started, /You carry all it needs\./);
      assert.ok(t.running);
      assert.match(t.context(), /A build of hut at .* is running/);
      assert.match(t.holdFinish() ?? "", /A build is still running/, "a finish is held back once while it runs");
      let status = "";
      for (let i = 0; i < 12 && t.running; i++) status = await t.execute("wait_build", { seconds: 60 });
      console.log(status);
      assert.match(status, /hut at .*: built, every block as wanted/);
      assert.deepEqual(differences(site, library.get("hut")!.structure, origin), []);
      assert.equal(t.pending(), null, "wait_build gave the news already");
      assert.deepEqual(helpersLeft(site, library.get("hut")!.structure, origin), []);
      assertDown(site, library.get("hut")!.structure, origin);
    } finally {
      site.body.reflexes.stop();
      quiet();
    }
  });

  test("a program pauses the build; a stop takes the helpers down; started again it goes on from what stands", async () => {
    const tower = library.get("tower")!.structure;
    await site.give({ ...KIT, stone_bricks: 70, dirt: 32 });
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      const t = tools();
      const origin = site.at(3, 0, -1);
      const args = { structure: "tower", x: origin.x, y: origin.y, z: origin.z };
      // Eight rings of 8, less the doorway's two.
      assert.match(await t.execute("build_structure", args), /To do: place 62\./);
      // Once a column stands, a program of the model: the build waits while it runs.
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline && !events.some((e) => e.type === "climb")) await new Promise((r) => setTimeout(r, 200));
      assert.ok(events.some((e) => e.type === "climb"), "it climbed");
      const clicksBefore = events.filter((e) => e.type === "click").length;
      const program = await site.body.runProgram("await mc.wait(4000); log('waited');", { timeoutMs: 20_000 });
      assert.equal(program.status, "ok", JSON.stringify(program.error));
      // A click already under way may end; none starts while the program runs.
      assert.ok(events.filter((e) => e.type === "click").length <= clicksBefore + 1, "no clicks while the program ran");
      const stopped = await t.execute("build_stop", { reason: "night falls" });
      console.log(stopped);
      assert.match(stopped, /^Stopped: what stands stays, the helper blocks are down\. tower at .*: stopped \(night falls\)/);
      assert.match(stopped, /build_structure again with tower at x=/);
      assert.deepEqual(helpersLeft(site, tower, origin), [], "every helper down at the stop");
      assertDown(site, tower, origin);
      const left = differences(site, tower, origin).length;
      assert.ok(left > 0 && left < 62, `part of it stands: ${left} cells to do`);
      // Started again: it goes on.
      const again = await t.execute("build_structure", args);
      assert.match(again, new RegExp(`To do: place ${left}\\.`));
      let status = "";
      for (let i = 0; i < 20 && t.running; i++) status = await t.execute("wait_build", { seconds: 60 });
      assert.match(status, /tower at .*: built/);
      assert.deepEqual(helpersLeft(site, tower, origin), []);
      assertDown(site, tower, origin);
    } finally {
      site.body.reflexes.stop();
      quiet();
    }
  });

  test("materials missing: said at the start, what it has placed, said again at the end", async () => {
    // Dirt for the columns its top row's ends want: the cobblestone is for the wall only.
    await site.give({ ...KIT, cobblestone: 20, dirt: 16 });
    const t = tools();
    const origin = site.at(-4, 0, 4);
    const started = await t.execute("build_structure", { structure: "wall", x: origin.x, y: origin.y, z: origin.z });
    // No chest near: the build looks, and says so (w6: it takes from chests by itself).
    assert.match(started, /Missing: cobblestone 7; the build takes it from the chests near/);
    let status = "";
    for (let i = 0; i < 6 && t.running; i++) status = await t.execute("wait_build", { seconds: 60 });
    console.log(status);
    assert.match(status, /wall at .*: not finished after \d+ s: 20 placed, still to do: place 7\. No chest near held: cobblestone 7/);
    assert.equal(differences(site, library.get("wall")!.structure, origin).length, 7);
  });

  test("w2d: a long dig as a player with little room: what the digs give is put away while it digs, nothing dropped", async () => {
    // The body's hands' copy of supply.itest.ts's test from afar (w6): a pit of 6 by 3 by 6 stone to
    // dig, 108 cobblestone, with two slots free. The hands put away (BuildHandsOptions.stash, wired
    // to the supply's storeSpoils in BuildTools.run) before a dig once fewer than 3 are free.
    const size = { x: 6, y: 3, z: 6 };
    const map: Record<string, string> = {};
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) map[`${x},${y},${z}`] = "air";
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tools-itest-"));
    fs.writeFileSync(path.join(dir, "pit.schem"), writeSchematic(cells(size, map)));
    const pits = StructureLibrary.standard(data, dir);
    const t = new BuildTools({ body: site.body, data, library: pits, log: (e) => events.push(e) });
    const origin = site.at(4, 0, -3);
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 5} ${origin.y + 2} ${origin.z + 5} minecraft:stone`);
    for (const c of [site.at(-3, 0, -1), site.at(-3, 0, 1)]) await site.cmd(`execute in minecraft:overworld run setblock ${c.x} ${c.y} ${c.z} minecraft:chest[facing=east]`);
    await site.give({ ...KIT, dirt: 16 });
    const free = site.bot.inventory.emptySlotCount();
    await site.give({ gravel: 64 * (free - 2) });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(site.bot.inventory.emptySlotCount(), 2, "two slots free");
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      await t.execute("build_structure", { structure: "pit", x: origin.x, y: origin.y, z: origin.z });
      let status = "";
      for (let i = 0; i < 10 && t.running; i++) status = await t.execute("wait_build", { seconds: 60 });
      console.log(status);
      assert.match(status, /pit at .*: built, every block as wanted/);
      assert.match(status, /put away [^.]*gravel/, "what was put away in the build's report");
      const stashed = events.filter((e) => e.type === "stashed");
      assert.ok(stashed.length >= 1, `put away while it dug: ${JSON.stringify(stashed)}`);
      const lying = await site.cmd(`execute in minecraft:overworld if entity @e[type=minecraft:item,x=${origin.x},y=${origin.y},z=${origin.z},distance=..40]`);
      assert.doesNotMatch(lying, /count: [1-9]/, `nothing on the ground: ${lying}`);
    } finally {
      site.body.reflexes.stop();
      quiet();
      t.dispose();
    }
  });
});
