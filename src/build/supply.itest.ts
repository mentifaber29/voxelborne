// Round w6, part 1: a build's materials fetched by code (src/build/supply.ts). A build bigger than
// the inventory, with an inventory full of what it does not need: spoils put away, the blocks
// taken in rounds and fetched again while it builds; what no chest holds said, and a store
// further off used once the model names it. Placed from afar for speed; the supply is the same
// for both ways of building. Needs a running server.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { inventoryCount } from "../body/items";
import { BuildTools } from "./agentTools";
import { StructureLibrary } from "./library";
import { writeSchematic } from "./schematic";
import { cells, data, differences } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("SupplyBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

/** A library of one structure, kept in a folder of its own. */
function libraryOf(name: string, map: Record<string, string>, size: { x: number; y: number; z: number }): StructureLibrary {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supply-itest-"));
  fs.writeFileSync(path.join(dir, `${name}.schem`), writeSchematic(cells(size, map)));
  return StructureLibrary.standard(data, dir);
}

function chestWith(p: { x: number; y: number; z: number }, stacks: Array<[string, number]>): string {
  const items = stacks.map(([item, count], slot) => `{Slot:${slot}b,id:"minecraft:${item}",count:${count}}`).join(",");
  return `execute in minecraft:overworld run setblock ${p.x} ${p.y} ${p.z} minecraft:chest[facing=east]{Items:[${items}]}`;
}

async function waitBuilt(tools: BuildTools, seconds = 600): Promise<string> {
  let out = "";
  for (let i = 0; i < seconds / 60; i++) {
    out = await tools.execute("wait_build", { seconds: 60 });
    if (!/running/.test(out)) break;
  }
  return out;
}

describe("a build's materials fetched by code (w6)", () => {
  test("a block of 2,560 cobblestone with the inventory full of dirt and gravel: spoils put away, the stone taken in rounds, all built", async () => {
    const size = { x: 16, y: 10, z: 16 };
    const map: Record<string, string> = {};
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) map[`${x},${y},${z}`] = "cobblestone";
    const library = libraryOf("block", map, size);
    const events: Array<Record<string, unknown>> = [];
    const send = (c: string): Promise<string> => site.cmd(c);
    const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send, log: (e) => events.push(e) });
    // Three chests west of the bot: 27 and 13 stacks of cobblestone, and an empty one.
    const a = site.at(-3, 0, -2), b = site.at(-3, 0, 0), c = site.at(-3, 0, 2);
    await site.cmd(chestWith(a, Array.from({ length: 27 }, () => ["cobblestone", 64] as [string, number])));
    await site.cmd(chestWith(b, Array.from({ length: 13 }, () => ["cobblestone", 64] as [string, number])));
    await site.cmd(chestWith(c, []));
    // The inventory nearly full of what the build does not need.
    await site.give({ diamond_pickaxe: 1, diamond_shovel: 1, bread: 8, dirt: 64 * 20, gravel: 64 * 10 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.ok(site.bot.inventory.emptySlotCount() <= 4, `the inventory nearly full: ${site.bot.inventory.emptySlotCount()} free`);
    const origin = site.at(4, 0, -8);
    const started = await tools.execute("build_structure", { structure: "block", x: origin.x, y: origin.y, z: origin.z });
    assert.match(started, /Missing: cobblestone 2560; the build takes it from the chests/);
    const ended = await waitBuilt(tools);
    console.log(ended);
    assert.deepEqual(differences(site, cells(size, map), origin), [], "every cell as wanted");
    assert.match(ended, /built, every block as wanted/);
    const rounds = events.filter((e) => e.type === "supply").length;
    const stored = events.filter((e) => e.type === "supply_stored");
    assert.ok(rounds >= 2, `fetched in rounds: ${rounds}`);
    assert.ok(stored.length >= 1, "spoils put away");
    assert.ok(inventoryCount(site.bot, "dirt") <= 64, `dirt kept for helpers only: ${inventoryCount(site.bot, "dirt")}`);
    assert.equal(inventoryCount(site.bot, "gravel"), 0, "the gravel put away");
    assert.ok(site.bot.inventory.emptySlotCount() >= 20, `room at the end: ${site.bot.inventory.emptySlotCount()} free`);
    tools.dispose();
  });

  test("what no chest near holds is said; a store further off, once named with use_chests_at, is taken from", async () => {
    const size = { x: 5, y: 2, z: 1 };
    const map: Record<string, string> = {};
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) map[`${x},${y},0`] = "oak_planks";
    const library = libraryOf("fence", map, size);
    const send = (c: string): Promise<string> => site.cmd(c);
    const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send });
    const near = site.at(-3, 0, 0);
    await site.cmd(chestWith(near, [["cobblestone", 64]]));
    const far = site.at(22, 0, 22);
    await site.cmd(chestWith(far, [["oak_planks", 64]]));
    await site.give({ diamond_pickaxe: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const origin = site.at(-14, 0, -14);
    await tools.execute("build_structure", { structure: "fence", x: origin.x, y: origin.y, z: origin.z });
    const first = await waitBuilt(tools, 120);
    console.log(first);
    assert.match(first, /No chest near held: oak_planks 10/);
    assert.match(await tools.execute("use_chests_at", { x: far.x, y: far.y, z: far.z }), /from now on/);
    await tools.execute("build_structure", { structure: "fence", x: origin.x, y: origin.y, z: origin.z });
    const second = await waitBuilt(tools, 180);
    console.log(second);
    assert.match(second, /built, every block as wanted/);
    assert.match(second, /took oak_planks 10/);
    tools.dispose();
  });

  test("BUILD_SUPPLY=given (tests of building): the chests first, what none holds given by command; built without the model fetching", async () => {
    const size = { x: 6, y: 3, z: 1 };
    const map: Record<string, string> = {};
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) map[`${x},${y},0`] = y === 2 ? "stone_bricks" : "oak_planks";
    const library = libraryOf("wall", map, size);
    const send = (c: string): Promise<string> => site.cmd(c);
    const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send, supply: "given" });
    // Planks for 5 of the 12 in a chest near; no stone bricks anywhere.
    await site.cmd(chestWith(site.at(-3, 0, 0), [["oak_planks", 5]]));
    await site.give({ diamond_pickaxe: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const origin = site.at(4, 0, -6);
    await tools.execute("build_structure", { structure: "wall", x: origin.x, y: origin.y, z: origin.z });
    const ended = await waitBuilt(tools, 120);
    console.log(ended);
    assert.match(ended, /built, every block as wanted/);
    assert.match(ended, /took oak_planks 5/);
    assert.match(ended, /Given for the build, as no chest near held it: (oak_planks 7, stone_bricks 6|stone_bricks 6, oak_planks 7)/);
    assert.deepEqual(differences(site, cells(size, map), origin), []);
    tools.dispose();
  });

  test("BUILD_SUPPLY=given, built as a player by a bot that carries nothing (a sub-agent just joined): the kit and the blocks given, built", async () => {
    const size = { x: 4, y: 3, z: 1 };
    const map: Record<string, string> = {};
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) map[`${x},${y},0`] = "cobblestone";
    const library = libraryOf("post", map, size);
    const send = (c: string): Promise<string> => site.cmd(c);
    const events: Array<Record<string, unknown>> = [];
    const tools = new BuildTools({ body: site.body, data, library, commands: send, supply: "given", log: (e) => events.push(e) });
    // A stone block in the way: a dig wants a pickaxe.
    const origin = site.at(3, 0, -3);
    await site.cmd(`execute in minecraft:overworld run setblock ${origin.x + 1} ${origin.y} ${origin.z} minecraft:stone`);
    assert.equal(site.bot.inventory.items().length, 0, "nothing carried");
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      await tools.execute("build_structure", { structure: "post", x: origin.x, y: origin.y, z: origin.z });
      const ended = await waitBuilt(tools, 300);
      console.log(ended);
      assert.match(ended, /built, every block as wanted/);
      assert.match(ended, /Given for the build, as no chest near held it: [^.]*diamond_pickaxe 1/);
      assert.match(ended, /cobblestone 1[12]/);
      assert.deepEqual(differences(site, cells(size, map), origin), []);
    } finally {
      site.body.reflexes.stop();
      quiet();
      tools.dispose();
    }
  });

  test("a long dig from afar with little room: what the digs give is put away while it digs, nothing dropped", async () => {
    // An undo or a terrain cut: 8 by 4 by 8 of stone to dig, 256 cobblestone given back, with 3
    // free slots. Without putting away mid-build, the gives past the room fall on the ground.
    const size = { x: 8, y: 4, z: 8 };
    const map: Record<string, string> = {};
    for (let x = 0; x < size.x; x++) for (let y = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) map[`${x},${y},${z}`] = "air";
    const library = libraryOf("pit", map, size);
    const send = (c: string): Promise<string> => site.cmd(c);
    const events: Array<Record<string, unknown>> = [];
    const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send, log: (e) => events.push(e) });
    const origin = site.at(4, 0, -4);
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 7} ${origin.y + 3} ${origin.z + 7} minecraft:stone`);
    await site.cmd(chestWith(site.at(-3, 0, -1), []));
    await site.cmd(chestWith(site.at(-3, 0, 1), []));
    await site.give({ diamond_pickaxe: 1, gravel: 64 * 33 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.ok(site.bot.inventory.emptySlotCount() <= 4, `little room: ${site.bot.inventory.emptySlotCount()} free`);
    await tools.execute("build_structure", { structure: "pit", x: origin.x, y: origin.y, z: origin.z });
    const ended = await waitBuilt(tools, 300);
    console.log(ended);
    assert.match(ended, /built, every block as wanted/);
    // old1 (docs/phases/old1.md): what lies round the dig, as agentTools.itest's long dig counts it (within 40 of the pit). The
    // bot's client knows every item in its view: on a test server's new world those were wildflowers 59 to 111 blocks from the
    // pit, down at y 63 to 141, off the site (14 in the coordinator's pass of 2026-12-09), no item the test gives or a dig gives.
    const pit = { x: origin.x + size.x / 2, y: origin.y + size.y / 2, z: origin.z + size.z / 2 };
    const lying = Object.values(site.bot.entities).filter((e) => e.name === "item" && Math.hypot(e.position.x - pit.x, e.position.y - pit.y, e.position.z - pit.z) <= 40);
    const what = lying.map((e) => `#${e.id} at (${e.position.x.toFixed(1)}, ${e.position.y.toFixed(1)}, ${e.position.z.toFixed(1)}): ${JSON.stringify((e.metadata as unknown[] | undefined)?.[8] ?? null)}`);
    assert.equal(lying.length, 0, `nothing on the ground: ${what.join("; ")}; events ${JSON.stringify(events.filter((e) => e.type !== "dug_remote").slice(-12))}`);
    assert.ok(events.filter((e) => e.type === "supply_stored").length >= 2, "put away while it dug, and at the end");
    tools.dispose();
  });
});
