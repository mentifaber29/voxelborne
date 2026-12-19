// spoil1 on the server (supply.ts setStore; docs/phases/spoil1.md): BUILD_SUPPLY=given, no chest near, the inventory full of
// what digs give (Toby's market hall of 2026-12-15: dirt, sand, gravel; 3 free slots). The knob off (the line): nothing of the
// stone given, the build not begun, "No chest near held". On: a chest given and set beside the bot on open ground, the spoils
// into it, the stone given, all built.
//
// Run with: npm run test:file -- src/build/spoil1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { inventoryCount } from "../body/items";
import { BuildTools } from "./agentTools";
import { StructureLibrary } from "./library";
import { writeSchematic } from "./schematic";
import { supplyKnobs } from "./supply";
import { cells, data, differences } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("SpoilBot");
});

after(async () => {
  supplyKnobs.setStore = true;
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  supplyKnobs.setStore = true;
  await site.reset();
});

async function waitBuilt(tools: BuildTools, seconds = 300): Promise<string> {
  let out = "";
  for (let i = 0; i < seconds / 60; i++) {
    out = await tools.execute("wait_build", { seconds: 60 });
    if (!/running/.test(out)) break;
  }
  return out;
}

const size = { x: 6, y: 4, z: 4 };
const map: Record<string, string> = {};
for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) map[`${x},${y},${z}`] = "cobblestone";

/** The block of 96 cobblestone built with the inventory full of spoils and no chest near; the words, the events, the chests standing. */
async function fullBuild(): Promise<{ ended: string; events: Array<Record<string, unknown>>; built: boolean; dirt: number; free: number }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spoil1-itest-"));
  fs.writeFileSync(path.join(dir, "block.schem"), writeSchematic(cells(size, map)));
  const library = StructureLibrary.standard(data, dir);
  const events: Array<Record<string, unknown>> = [];
  const send = (c: string): Promise<string> => site.cmd(c);
  const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send, supply: "given", log: (e) => events.push(e) });
  try {
    await site.give({ diamond_pickaxe: 1, dirt: 64 * 18, sand: 64 * 10, gravel: 64 * 4 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.ok(site.bot.inventory.emptySlotCount() <= 4, `the inventory nearly full: ${site.bot.inventory.emptySlotCount()} free`);
    const origin = site.at(5, 0, -6);
    await tools.execute("build_structure", { structure: "block", x: origin.x, y: origin.y, z: origin.z });
    const ended = await waitBuilt(tools);
    return { ended, events, built: differences(site, cells(size, map), origin).length === 0, dirt: inventoryCount(site.bot, "dirt"), free: site.bot.inventory.emptySlotCount() };
  } finally {
    tools.dispose();
  }
}

describe("spoil1: the spoils of a build get a store of their own", () => {
  test("the knob off: nothing given, not built, 'No chest near held'; on: a store set, the spoils in it, all built", { timeout: 600000 }, async (t) => {
    supplyKnobs.setStore = false;
    const off = await fullBuild();
    t.diagnostic(`OFF: built ${off.built}, free ${off.free}: ${off.ended}`);
    assert.equal(off.built, false);
    assert.match(off.ended, /No chest near held: cobblestone/);
    await site.reset();
    supplyKnobs.setStore = true;
    const on = await fullBuild();
    const set = on.events.filter((e) => e.type === "supply_store_set");
    t.diagnostic(`ON: built ${on.built}, free ${on.free}, dirt ${on.dirt}, stores set ${JSON.stringify(set)}: ${on.ended}`);
    assert.equal(set.length, 1, `one store set: ${JSON.stringify(on.events.filter((e) => /^supply/.test(String(e.type))))}`);
    assert.equal(set[0]!.chest, "given");
    assert.equal(on.built, true, on.ended);
    assert.match(on.ended, /built, every block as wanted/);
    assert.match(on.ended, /put away [^.]*sand 640/);
    assert.ok(on.dirt <= 64, `dirt kept for helpers only: ${on.dirt}`);
  });
});
