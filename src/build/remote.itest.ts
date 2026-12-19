// Placing from afar (BUILD_PLACE=remote, src/build/remoteHands.ts; the owner, 2026-11-19): every
// cell within the radius by command, in its exact state, the items out of the inventory, a dig's
// drop given; the bot walks only to get within the radius. Needs a running server.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import os from "node:os";
import { goals } from "mineflayer-pathfinder";
import { inventoryCount } from "../body/items";
import { runGoal } from "../body/nav";
import { BuildTools } from "./agentTools";
import { StructureLibrary } from "./library";
import { materialBill } from "./materials";
import { bodyInCell, remoteHands, remoteKnobs } from "./remoteHands";
import { isAir } from "./blockState";
import { eachCell, readSchematic } from "./schematic";
import { cells, data, differences, helpersLeft, notExact, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("RemoteBuildBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

function handsFor(radius: number, events: Array<Record<string, unknown>>) {
  return remoteHands(site.body.context(AbortSignal.timeout(10 * 60_000)), { data, send: (c) => site.cmd(c), radius, log: (e) => events.push(e), settled: () => site.body.settled() });
}

describe("placing from afar (BUILD_PLACE=remote)", () => {
  test("w5b's stone cottage from where the bot stands: every block exact, the bill out of the inventory, no step, no helper", async () => {
    const structure = readSchematic(fs.readFileSync(path.join(__dirname, "fixtures", "stone-cottage.schem")));
    // Beside the bot, not round it: since ct41 a builder that stands in a cell of its build steps out of it
    // (Sara's case below), and this test is about the one that has no reason to move.
    const origin = site.at(3, 0, -3);
    const bill = materialBill([...eachCell(structure)].map((c) => c.state), data).items;
    await site.give({ ...bill, dirt: (bill.dirt ?? 0) + 4 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const before = Object.fromEntries(Object.keys(bill).map((item) => [item, inventoryCount(site.bot, item)]));
    const start = site.bot.entity.position.clone();
    const events: Array<Record<string, unknown>> = [];
    const r = await runBuild(site, structure, origin, { hands: handsFor(40, events), reflexes: false });
    assert.deepEqual(differences(site, structure, origin), [], "every cell as wanted");
    assert.deepEqual(notExact(site, structure, origin), [], "every block exactly as the drafter wrote it");
    assert.deepEqual(helpersLeft(site, structure, origin), [], "no helper, no water");
    assert.ok(site.bot.entity.position.distanceTo(start) < 1.5, `it stood where it was: moved ${site.bot.entity.position.distanceTo(start).toFixed(1)}`);
    assert.equal(events.filter((e) => e.type === "remote_walk").length, 0);
    // The bill came out of the inventory, item for item (the ground's dirt dug and placed again aside).
    for (const [item, n] of Object.entries(bill)) {
      if (item === "dirt") continue;
      assert.equal(before[item]! - inventoryCount(site.bot, item), n, `${item}: ${n} used`);
    }
    console.log(`from afar: ${r.report.placed} placed in ${Math.round(r.report.seconds)} s, ${r.report.dug} dug`);
  });

  test("a wall past the radius: the bot walks until it is within it; a dig gives what a player's would", async () => {
    const map: Record<string, string> = {};
    for (let x = 0; x < 5; x++) for (let y = 0; y < 3; y++) map[`${x},${y},0`] = "oak_planks";
    const structure = cells({ x: 5, y: 3, z: 2 }, map);
    const origin = site.at(18, 0, 18);
    // Stone in the box where the structure wants air: dug, and the bot given cobblestone for it.
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z + 1} ${origin.x + 4} ${origin.y} ${origin.z + 1} minecraft:stone`);
    await site.give({ oak_planks: 15 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const cobble = inventoryCount(site.bot, "cobblestone");
    const events: Array<Record<string, unknown>> = [];
    await runBuild(site, structure, origin, { hands: handsFor(8, events), reflexes: false });
    assert.deepEqual(differences(site, structure, origin), [], "every cell as wanted");
    assert.ok(events.some((e) => e.type === "remote_walk"), "it walked nearer");
    assert.ok(site.bot.entity.position.distanceTo(new Vec3(origin.x + 2.5, origin.y, origin.z + 0.5)) < 12, "near the wall at the end");
    assert.equal(inventoryCount(site.bot, "cobblestone") - cobble, 5, "five stone dug, five cobblestone given");
    assert.equal(inventoryCount(site.bot, "oak_planks"), 0, "the planks used");
  });

  for (const fix of [false, true]) {
    test(`ct41, Sara's case: the builder stands on the house's wall line while it builds from afar, ${fix ? "the fix" : "the line of before"}`, async () => {
      // town3-s7 (2026-12-02): Sara stood on the grass where the mason house's north wall was to
      // stand, two blocks over the house's bottom layer. From afar her build dug the ground under
      // her (she fell into the pit), set the cobblestone layer into her feet and the sill log into
      // her head. She took 10 hearts and then stood walled in for 85 minutes: no chest reached, no
      // walk finished. The same box here: a full layer two under the bot's feet, the floor with its
      // sill round it one under them, two rows of wall where it stands.
      const map: Record<string, string> = {};
      for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) {
        const ring = x === 0 || x === 4 || z === 0 || z === 4;
        map[`${x},0,${z}`] = "cobblestone";
        map[`${x},1,${z}`] = ring ? "oak_log[axis=x]" : "oak_planks";
        if (ring) for (const y of [2, 3]) map[`${x},${y},${z}`] = "stone_bricks";
      }
      // A way in, so the room is no closed box: the door's two cells stay open.
      delete map["1,2,4"];
      delete map["1,3,4"];
      const structure = cells({ x: 5, y: 4, z: 5 }, map);
      // The bot's cell is the middle of the south wall, at the wall's first row.
      const origin = site.at(-2, -2, -4);
      // Ground under the pit, as the earth under a foundation: the site has air under its floor.
      await site.cmd(`execute in minecraft:overworld run fill ${origin.x - 1} ${origin.y - 1} ${origin.z - 1} ${origin.x + 5} ${origin.y - 1} ${origin.z + 5} minecraft:stone`);
      const bill = materialBill([...eachCell(structure)].map((c) => c.state), data).items;
      await site.give(bill);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const events: Array<Record<string, unknown>> = [];
      remoteKnobs.keepBodiesClear = fix;
      let r;
      try {
        r = await runBuild(site, structure, origin, { hands: handsFor(40, events), reflexes: false, timeoutMs: 3 * 60_000 });
      } finally {
        remoteKnobs.keepBodiesClear = true;
      }
      const inBlocks = [...eachCell(structure)]
        .filter((c) => !isAir(c.state))
        .map((c) => ({ x: origin.x + c.x, y: origin.y + c.y, z: origin.z + c.z }))
        .filter((p) => bodyInCell(site.bot.entity.position, p) && site.bot.blockAt(new Vec3(p.x, p.y, p.z))?.boundingBox === "block");
      const asides = events.filter((e) => e.type === "remote_step_aside").length;
      console.log(`${fix ? "fix" : "before"}: lowest health ${r.lowestHealth.toFixed(1)}, died ${r.died}, in ${inBlocks.length} built cells at the end, stepped aside ${asides} times, ${r.report.failures.length} failures`);
      if (!fix) {
        // The case itself, so that the fix is measured against something: walled in or hurt.
        assert.ok(inBlocks.length > 0 || r.lowestHealth < 20 || r.died, "the line of before sets blocks into the builder");
        return;
      }
      assert.equal(r.died, false);
      assert.equal(r.lowestHealth, 20, "no block ever stood in its head");
      assert.deepEqual(inBlocks, [], "it stands in no block of the house");
      assert.ok(asides >= 1, "it stepped out of a cell before the block went in");
      assert.deepEqual(differences(site, structure, origin), [], "every cell as wanted all the same");
      // And it is not shut in: a walk to a spot outside the house ends.
      const out = site.at(8, 0, 8);
      await runGoal(site.body.context(AbortSignal.timeout(60_000)), new goals.GoalNear(out.x, out.y, out.z, 1), 45_000, "away from the house");
    });
  }

  test("too few blocks: it places what it has and says what is missing", async () => {
    const map: Record<string, string> = {};
    for (let x = 0; x < 4; x++) map[`${x},0,0`] = "cobblestone";
    const structure = cells({ x: 4, y: 1, z: 1 }, map);
    const origin = site.at(3, 0, -2);
    await site.give({ cobblestone: 2 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const r = await runBuild(site, structure, origin, { hands: handsFor(40, []), reflexes: false });
    assert.equal(r.report.placed, 2);
    assert.ok(r.report.failures.some((f) => /no cobblestone carried/.test(f.why)), JSON.stringify(r.report.failures.slice(0, 2)));
  });

  for (const beside of ["stone", "bedrock"] as const) {
    test(`a built wall and a walk across it, ${beside} beside it: what the walk digs of the wall is put back right behind the bot`, async () => {
      // w2c, settlement run 7: the model's walk back to the chests dug eight cobblestone out of a
      // house's corner. The owner: dig a built block only when there is no other way, and put it
      // back right behind the bot, one block deep at a time.
      const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
      const events: Array<Record<string, unknown>> = [];
      const send = (c: string): Promise<string> => site.cmd(c);
      const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send, log: (e) => events.push(e) });
      const origin = site.at(-4, 0, 3);
      await site.give({ cobblestone: 27 });
      await new Promise((resolve) => setTimeout(resolve, 500));
      await tools.execute("build_structure", { structure: "wall", x: origin.x, y: origin.y, z: origin.z });
      assert.match(await tools.execute("wait_build", { seconds: 120 }), /built/);
      // The wall's line run on to both edges of the site: stone, which may be dug, or bedrock, which may not.
      const o = site.at(0, 0, 0);
      await site.cmd(`execute in minecraft:overworld run fill ${o.x - 24} ${o.y} ${origin.z} ${origin.x - 1} ${o.y + 2} ${origin.z} minecraft:${beside}`);
      await site.cmd(`execute in minecraft:overworld run fill ${origin.x + 9} ${o.y} ${origin.z} ${o.x + 24} ${o.y + 2} ${origin.z} minecraft:${beside}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const to = site.at(0, 0, 6);
      try {
        await runGoal(site.body.context(AbortSignal.timeout(120_000)), new goals.GoalBlock(to.x, to.y, to.z), 90_000, "across the wall");
        await new Promise((resolve) => setTimeout(resolve, 1500));
      } finally {
        tools.dispose();
      }
      const broken: string[] = [];
      for (let x = 0; x < 9; x++) for (let y = 0; y < 3; y++) {
        const name = site.bot.blockAt(new Vec3(origin.x + x, origin.y + y, origin.z))?.name;
        if (name !== "cobblestone") broken.push(`(${x},${y}) ${name}`);
      }
      assert.deepEqual(broken, [], "the wall whole at the end");
      assert.ok(site.bot.entity.position.distanceTo(new Vec3(to.x + 0.5, to.y, to.z + 0.5)) < 1.5, "across");
      const through = events.filter((e) => e.type === "built_dug_through").length;
      const restored = events.filter((e) => e.type === "built_restored").length;
      console.log(`${beside}: ${through} built blocks dug through, ${restored} put back`);
      assert.equal(restored, through, "every built block dug put back");
      if (beside === "bedrock") assert.ok(through >= 2, `no other way than through the wall: ${through}`);
    });
  }
});
