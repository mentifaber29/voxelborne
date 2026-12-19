// store1 (docs/phases/store1.md; the beach village, 2026-12-08): a chest that cannot be opened is no store of a build, on
// a server. A buried treasure under the beach's sand was the nearest "chest" to three builders; the walks toward it ended
// in the water hole beside it. Here: a chest in the floor with a block of sand on it, three blocks from the bot, holding
// the build's bricks; an open chest seven blocks off holding them too; four stone bricks to set. With the supply's knob
// off (the line before: the nearest chest is walked to and does not open) and on (left out, said once).
//   npm run test:file -- src/build/shutChest.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { BuildTools } from "./agentTools";
import { StructureLibrary } from "./library";
import { writeSchematic } from "./schematic";
import { supplyKnobs } from "./supply";
import { cells, data } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("ShutChestBot");
});
after(async () => {
  supplyKnobs.shutChests = true;
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  supplyKnobs.shutChests = true;
  await site.reset();
});

function chestWith(p: { x: number; y: number; z: number }, stacks: Array<[string, number]>): string {
  const items = stacks.map(([item, count], slot) => `{Slot:${slot}b,id:"minecraft:${item}",count:${count}}`).join(",");
  return `execute in minecraft:overworld run setblock ${p.x} ${p.y} ${p.z} minecraft:chest[facing=east]{Items:[${items}]}`;
}

for (const arm of ["line", "fix"] as const) {
  test(`store1 a chest under sand beside the site, an open one further off: ${arm}`, async (t) => {
    supplyKnobs.shutChests = arm === "fix";
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shut-chest-itest-"));
    const size = { x: 4, y: 1, z: 1 };
    fs.writeFileSync(path.join(dir, "row.schem"), writeSchematic(cells(size, { "0,0,0": "stone_bricks", "1,0,0": "stone_bricks", "2,0,0": "stone_bricks", "3,0,0": "stone_bricks" })));
    const library = StructureLibrary.standard(data, dir);
    const events: Array<Record<string, unknown>> = [];
    const send = (c: string): Promise<string> => site.cmd(c);
    const tools = new BuildTools({ body: site.body, data, library, place: { mode: "remote", radius: 40, send }, commands: send, log: (e) => events.push(e) });
    // The buried one: in the floor three west of the bot, a block of sand on it. The open one: on the floor seven west.
    const buried = site.at(-3, -1, 0);
    const open = site.at(-7, 0, 2);
    await site.cmd(chestWith(buried, [["stone_bricks", 16]]));
    await site.cmd(`execute in minecraft:overworld run setblock ${buried.x} ${buried.y + 1} ${buried.z} minecraft:sand`);
    await site.cmd(chestWith(open, [["stone_bricks", 16]]));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const origin = site.at(3, 0, -3);
    const t0 = Date.now();
    const started = await tools.execute("build_structure", { structure: "row", x: origin.x, y: origin.y, z: origin.z });
    assert.match(started, /stone_bricks 4/);
    let ended = "";
    for (let i = 0; i < 6; i++) {
      ended = await tools.execute("wait_build", { seconds: 30 });
      if (!/running/.test(ended)) break;
    }
    const seconds = Math.round((Date.now() - t0) / 100) / 10;
    const k = `${buried.x},${buried.y},${buried.z}`;
    const unread = events.filter((e) => e.type === "supply_unread").map((e) => `${String(e.chest)}: ${String(e.why).slice(0, 140)}`);
    const shut = events.filter((e) => e.type === "supply_shut");
    console.log(`MEASURE store1 ${arm} ${JSON.stringify({ seconds, unread, shut, ended: ended.split("\n")[0].slice(0, 160), sandStill: site.bot.blockAt(site.bot.entity.position.clone().set(buried.x, buried.y + 1, buried.z))?.name })}`);
    t.diagnostic(ended.slice(0, 300));
    assert.match(ended, /built|complete|done/i, ended);
    if (arm === "line") {
      assert.ok(unread.some((u) => u.startsWith(k)), `the line: the buried chest walked to and not opened: ${JSON.stringify(unread)}`);
    } else {
      assert.deepEqual(shut.map((e) => e.chest), [k], "left out, said once");
      assert.ok(!unread.some((u) => u.startsWith(k)), JSON.stringify(unread));
    }
  });
}
