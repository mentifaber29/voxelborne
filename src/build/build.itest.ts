// Round w2: the body builds structures on the server, in survival, with the materials the harness
// gives: every block in its state (stairs, slabs, logs, torches, doors, beds, signs, ...), the parts
// out of reach from helper columns, a floating block from a line of helpers, walled in and dug free;
// every helper gone afterwards, every click looked at and within reach. How it moves and what
// interrupts it: src/build/buildMoves.itest.ts. Needs a running server (npm run servers:up -- 1).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Vec3 } from "vec3";
import { after, before, beforeEach, describe, test } from "node:test";
import { worldOf } from "../body/buildHands";
import { diffStructure } from "./diff";
import { describeBuild } from "./execute";
import { parseBlockState } from "./blockState";
import { materialBill } from "./materials";
import { StructureLibrary } from "./library";
import { readSchematic } from "./schematic";
import { KIT, assertBuilt, assertClickedAsAPlayer, assertDown, assertTidy, cells, data, giveFor, helpersLeft, notExact, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("BuildTestBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

describe("the body builds (w2)", () => {
  for (const directional of [false, true]) test(`every block in its state, ${directional ? "by look and click alone" : "a plain click and the state by command"}: stairs each way and upside down, slabs, logs, torch, ladder, signs, button, lanterns, door, bed, furnace, chest, trapdoor`, async () => {
    const wall: Record<string, string> = {};
    for (let x = 0; x <= 8; x++) for (let y = 0; y <= 3; y++) wall[`${x},${y},6`] = "cobblestone";
    const structure = cells(
      { x: 9, y: 4, z: 7 },
      {
        ...wall,
        "0,0,1": "oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]",
        "1,0,1": "oak_stairs[facing=west,half=bottom,shape=straight,waterlogged=false]",
        "2,0,1": "oak_stairs[facing=south,half=bottom,shape=straight,waterlogged=false]",
        "3,0,1": "oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]",
        "4,0,1": "oak_slab[type=bottom,waterlogged=false]",
        "5,0,1": "oak_slab[type=top,waterlogged=false]",
        "6,0,1": "cobblestone",
        "7,0,1": "quartz_slab[type=double,waterlogged=false]",
        "8,0,1": "lantern[hanging=false,waterlogged=false]",
        "0,0,3": "oak_log[axis=x]",
        "1,0,3": "oak_log[axis=z]",
        "2,0,3": "oak_log[axis=y]",
        "3,0,3": "oak_sign[rotation=4,waterlogged=false]",
        "4,0,3": "oak_door[facing=south,half=lower,hinge=left,open=false,powered=false]",
        "4,1,3": "oak_door[facing=south,half=upper,hinge=left,open=false,powered=false]",
        "6,0,3": "red_bed[facing=east,occupied=false,part=foot]",
        "7,0,3": "red_bed[facing=east,occupied=false,part=head]",
        "3,0,4": "oak_trapdoor[facing=east,half=bottom,open=false,powered=false,waterlogged=false]",
        "0,0,5": "furnace[facing=west,lit=false]",
        "6,0,5": "chest[facing=south,type=single,waterlogged=false]",
        // On the wall's north face (the wall is at z 6, south of these): they face north, away from it.
        "1,2,5": "wall_torch[facing=north]",
        "2,0,5": "ladder[facing=north,waterlogged=false]",
        "2,1,5": "ladder[facing=north,waterlogged=false]",
        "3,1,5": "oak_wall_sign[facing=north,waterlogged=false]",
        "4,1,5": "stone_button[face=wall,facing=north,powered=false]",
        // Upside down against the wall's upper half: placed looking south at it.
        "5,1,5": "spruce_stairs[facing=south,half=top,shape=straight,waterlogged=false]",
        "7,3,5": "cobblestone",
        "7,2,5": "lantern[hanging=true,waterlogged=false]"
      }
    );
    const origin = site.at(-4, 0, 3);
    await giveFor(site, structure, origin, { dirt: 32, diamond_axe: 1 });
    const r = await runBuild(site, structure, origin, { directional });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    const set = r.events.filter((e) => e.type === "state_set");
    if (!directional) assert.deepEqual(notExact(site, structure, origin), [], "every block exactly as the structure says, its shape too");
    if (directional) assert.equal(set.length, 0, "no command without one");
    else {
      // The clicks that give the state come first; a command only where one came out otherwise or had no spot.
      assert.ok(set.every((e) => e.ok === true), `states set by command: ${JSON.stringify(set.slice(0, 3))}`);
      // The bed's other half goes where the look points: never set by command.
      assert.ok(!set.some((e) => String(e.to).includes("bed")));
    }
  });

  test("a tower out of reach from the ground and a block floating beside its top: helper columns and a helper line, all gone afterwards", async () => {
    const map: Record<string, string> = {};
    for (let y = 0; y < 9; y++) for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) if (x === 0 || x === 4 || z === 0 || z === 4) map[`${x},${y},${z}`] = "stone_bricks";
    map["7,8,2"] = "glass";
    const structure = cells({ x: 8, y: 9, z: 5 }, map);
    const origin = site.at(3, 0, -2);
    await giveFor(site, structure, origin, { dirt: 64 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 20 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    assert.ok(r.report.helpers.placed >= 2, "a line of helpers to the glass");
  });

  test("walled in a closed room: it digs itself free, builds outside, and puts the wall back", async () => {
    const map: Record<string, string> = {};
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) for (let y = 0; y < 4; y++) if (y === 3 || x === 0 || x === 4 || z === 0 || z === 4) map[`${x},${y},${z}`] = "stone_bricks";
    map["7,0,2"] = "cobblestone";
    const structure = cells({ x: 8, y: 4, z: 5 }, map);
    const origin = site.at(3, 0, -2);
    // The room stands already, by command, with the bot inside it.
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 4} ${origin.y + 3} ${origin.z + 4} minecraft:stone_bricks hollow`);
    await site.cmd(`execute in minecraft:overworld run tp {bot} ${origin.x + 2.5} ${origin.y} ${origin.z + 2.5}`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await site.give({ ...KIT, cobblestone: 2, stone_bricks: 4, dirt: 16 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    assertTidy(site, structure, origin, r);
    const escaped = r.events.filter((e) => e.type === "escaped");
    console.log(`escaped: ${JSON.stringify(escaped)}`);
    assert.ok(escaped.length >= 1, "it dug itself out");
    assert.ok(r.report.passes >= 2, "and a pass put the wall back");
  });

  test("a lawn with a path: grass is placed as dirt, which the game greens, and counts as built", async () => {
    const map: Record<string, string> = {};
    // A path of cobblestone through it (a dirt path is dirt and a shovel's click: not built yet).
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) map[`${x},0,${z}`] = z === 2 ? "cobblestone" : "grass_block[snowy=false]";
    const structure = cells({ x: 5, y: 1, z: 5 }, map);
    const bill = materialBill(Object.values(map).map((s) => parseBlockState(s)), data);
    assert.ok(!("grass_block" in bill.items), `no grass block in the bill (silk touch): ${JSON.stringify(bill.items)}`);
    const origin = site.at(-2, 0, 3);
    await giveFor(site, structure, origin, { dirt: 8 });
    const r = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
  });

  test("with too few blocks: it builds what it has, says what is missing, and still takes every helper down", async () => {
    const structure = cells({ x: 3, y: 7, z: 3 }, (() => {
      const map: Record<string, string> = {};
      for (let y = 0; y < 7; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) if (x !== 1 || z !== 1) map[`${x},${y},${z}`] = "stone_bricks";
      return map;
    })());
    const origin = site.at(3, 0, -1);
    // 56 bricks wanted, 40 given: the top two layers want columns, and run out half way.
    await site.give({ ...KIT, stone_bricks: 40, dirt: 32 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    assertClickedAsAPlayer(r);
    assert.equal(r.report.placed, 40, "every brick it had");
    const missing = r.report.failures.filter((f) => /no stone_bricks carried/.test(f.why));
    assert.equal(new Set(missing.map((f) => `${f.pos.x},${f.pos.y},${f.pos.z}`)).size, 16, "the 16 it had no bricks for, said");
    assert.equal(diffStructure(structure, origin, worldOf(site.bot), data).counts.place, 16);
    assert.deepEqual(helpersLeft(site, structure, origin), [], "every helper down");
    assertDown(site, structure, origin);
    assert.ok(r.report.passes <= 2, `it stops trying once a pass places nothing: ${r.report.passes} passes`);
  });

  test("w2d: a floor is not laid over cells left for lack of their block: their way in stays open, and the next take fills them", async () => {
    // Settlement run 6 (w5c, finding 8): with no cobblestone after the bot's death, the first take
    // laid the spruce floor over the cobblestone layer, and the takes after had "no spot to stand on"
    // for those 53 cells. Here a foundation of cobblestone round a middle of stone bricks the bot
    // does not carry, and a floor of planks over all of it.
    const map: Record<string, string> = {};
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) {
      map[`${x},0,${z}`] = x > 0 && x < 4 && z > 0 && z < 4 ? "stone_bricks" : "cobblestone";
      map[`${x},1,${z}`] = "oak_planks";
    }
    const structure = cells({ x: 5, y: 2, z: 5 }, map);
    const origin = site.at(-2, 0, 3);
    await site.give({ ...KIT, cobblestone: 17, oak_planks: 26, dirt: 32 });
    const first = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    const left = new Set(diffStructure(structure, origin, worldOf(site.bot), data).cells.map((c) => `${c.pos.x - origin.x},${c.pos.y - origin.y},${c.pos.z - origin.z}`));
    const middle: string[] = [];
    for (let x = 1; x < 4; x++) for (let z = 1; z < 4; z++) middle.push(`${x},0,${z}`, `${x},1,${z}`);
    assert.deepEqual([...left].sort(), middle.sort(), "the bricks lacking, and the planks over them open");
    assert.equal(first.report.failures.filter((f) => /^kept open as the way in to .*, which waits for stone_bricks$/.test(f.why)).length >= 9, true, describeBuild(first.report));
    assert.deepEqual(helpersLeft(site, structure, origin), [], "every helper down");
    // The model brings the bricks and takes the package again.
    await site.give({ stone_bricks: 10 });
    const again = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    assertTidy(site, structure, origin, again);
    assertDown(site, structure, origin);
    console.log(`lacking: first take ${first.report.placed} placed in ${Math.round(first.report.seconds)} s, the second ${again.report.placed} in ${Math.round(again.report.seconds)} s`);
  });

  test("a pool where the structure wants air: every cell filled with a helper first, the fillers dug once no water runs back", async () => {
    const map: Record<string, string> = {};
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) for (let y = 0; y < 2; y++) if (x === 0 || z === 0 || x === 4 || z === 4) map[`${x},${y},${z}`] = "cobblestone";
    const structure = cells({ x: 5, y: 2, z: 5 }, map);
    const origin = site.at(3, 0, -2);
    // The basin stands already, full of water: nine sources inside it.
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 4} ${origin.y + 1} ${origin.z + 4} minecraft:cobblestone`);
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x + 1} ${origin.y} ${origin.z + 1} ${origin.x + 3} ${origin.y + 1} ${origin.z + 3} minecraft:air`);
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x + 1} ${origin.y} ${origin.z + 1} ${origin.x + 3} ${origin.y} ${origin.z + 3} minecraft:water`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await site.give({ ...KIT, dirt: 16 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    assert.equal(r.events.filter((e) => e.type === "drained").length, 9, "nine cells of water filled");
  });

  test("w2d: the library's cottage, the owner's vanilla test house: stairs, door, fence and gate, panes, logs, torch", async () => {
    const structure = StructureLibrary.standard(data, "no such dir").get("cottage")!.structure;
    // On the site's stone (on the eval's grass the floor turns the grass under it to dirt, which the
    // check for helpers left would take for helpers).
    const origin = site.at(-2, 0, -3);
    await giveFor(site, structure, origin, { dirt: 32 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.deepEqual(notExact(site, structure, origin), [], "every block exactly as the structure says");
    console.log(`cottage: ${r.report.placed} placed in ${Math.round(r.report.seconds)} s over ${r.report.passes} passes, ${r.report.helpers.placed} helpers, ${r.events.filter((e) => e.type === "climb").length} columns`);
    // Each block once (w2d, bw6-cottage's first run: the wall beside the door dug at the pass end to
    // get at a helper left in the room, placed again, and with the bill's blocks alone one short).
    assert.equal(r.report.placed, 102, "every block placed once, none of the build's own dug again");
  });

  test("w5b's stone cottage, as the drafter made it: its eave stairs and its door placed, a plain click and a command where no click gives the state", async () => {
    // Cut from run 3's package (src/build/fixtures/README.md): there the eave stairs and the door
    // found "no spot to stand on" and took four more takes of the package.
    const structure = readSchematic(fs.readFileSync(path.join(__dirname, "fixtures", "stone-cottage.schem")));
    const origin = site.at(-4, 0, -3);
    await giveFor(site, structure, origin, { dirt: 64 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 20 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    assert.equal(r.events.filter((e) => e.type === "no_spot").length, 0, "a spot for every block");
    assert.ok(r.events.filter((e) => e.type === "state_set").every((e) => e.ok === true));
    // Every block as the drafter wrote it: the stairs' shapes, and its bare stairs as the default.
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.deepEqual(notExact(site, structure, origin), [], "every block exactly as the structure says");
    console.log(`stone cottage: ${r.report.placed} placed in ${Math.round(r.report.seconds)} s, ${r.events.filter((e) => e.type === "state_set").length} states set, ${r.report.helpers.placed} helpers`);
  });

  test("run 6's oak cottage, a flat ceiling of planks on a rim of logs: placed against the blocks already standing, not one helper under each plank", async () => {
    // cottage-two of w5c's run 6 (src/build/fixtures/README.md). There each ceiling plank went on a
    // dirt helper placed under it and dug again: 166 helpers, about 4 cells a minute under the roof.
    // Its rim is logs lying along the walls, which the order waited for a block along their axis for.
    const structure = readSchematic(fs.readFileSync(path.join(__dirname, "fixtures", "oak-cottage.schem")));
    const origin = site.at(-4, 0, -4);
    await giveFor(site, structure, origin, { dirt: 64 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 25 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.deepEqual(notExact(site, structure, origin), [], "every block exactly as the structure says");
    const clicks = r.events.filter((e) => e.type === "click");
    console.log(`oak cottage: ${r.report.placed} placed in ${Math.round(r.report.seconds)} s over ${r.report.passes} passes, ${r.report.helpers.placed} helpers, ${clicks.length} clicks, ${r.events.filter((e) => e.type === "climb").length} columns, ${r.events.filter((e) => e.type === "state_set").length} states set`);
    assert.ok(r.report.helpers.placed <= 4, `helpers for floating parts: ${r.report.helpers.placed}`);
  });

  test("a pond the structure wants full: the cell poured, and the bucket filled again at water that fills itself", async () => {
    // A dirt ring round six cells of water; four of them are water already (two by two: each fills
    // again once scooped), two are dirt, which the build digs and pours.
    const map: Record<string, string> = {};
    for (let x = 0; x < 4; x++) for (let z = 0; z < 5; z++) map[`${x},0,${z}`] = x === 0 || x === 3 || z === 0 || z === 4 ? "dirt" : "water[level=0]";
    const structure = cells({ x: 4, y: 1, z: 5 }, map);
    const origin = site.at(3, 0, -2);
    const o = origin;
    await site.cmd(`execute in minecraft:overworld run fill ${o.x} ${o.y} ${o.z} ${o.x + 3} ${o.y} ${o.z + 4} minecraft:dirt`);
    await site.cmd(`execute in minecraft:overworld run fill ${o.x + 1} ${o.y} ${o.z + 1} ${o.x + 2} ${o.y} ${o.z + 2} minecraft:water`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await site.give({ ...KIT, dirt: 16 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    // Nothing is placed here (dug and poured only): built, and no water nor helper outside the ring.
    assertBuilt(site, structure, origin, r);
    assert.deepEqual(helpersLeft(site, structure, origin), [], "no water out of the pond");
    assertDown(site, structure, origin);
    assert.equal(r.report.placed, 0, "the ring held: nothing of it to put back");
    // The kit's shovel for the dirt, not the bare hand that gathering keeps it for.
    const digs = r.events.filter((e) => e.type === "dig");
    assert.ok(digs.length > 0 && digs.every((e) => e.tool === "diamond_shovel"), `dug with: ${digs.map((e) => e.tool).join(", ")}`);
    assert.ok(r.report.poured >= 1, `poured: ${r.report.poured}`);
    assert.ok(r.events.some((e) => e.type === "refilled"), "the bucket filled again");
    assert.equal(site.bot.inventory.items().filter((i) => i.name === "water_bucket").length, 1, "the water bucket is full at the end, for the next fall");
  });

  test("a drop sealed in stone beside the build: the hands gather by walking only, and leave it and its stone", async () => {
    // w2b's settlement run 4: a drop in a hole beside the site took the pathfinder 12 blocks down
    // through the rock. Here a dirt item lies in a closed box of stone two blocks from a short wall.
    const map: Record<string, string> = {};
    for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) map[`${x},${y},0`] = "cobblestone";
    const structure = cells({ x: 4, y: 2, z: 1 }, map);
    const origin = site.at(3, 0, -2);
    const box = { x: origin.x + 1, y: origin.y, z: origin.z + 3 };
    await site.cmd(`execute in minecraft:overworld run fill ${box.x} ${box.y} ${box.z} ${box.x + 2} ${box.y + 2} ${box.z + 2} minecraft:stone`);
    await site.cmd(`execute in minecraft:overworld run setblock ${box.x + 1} ${box.y + 1} ${box.z + 1} minecraft:air`);
    await site.cmd(`execute in minecraft:overworld run summon minecraft:item ${box.x + 1.5} ${box.y + 1} ${box.z + 1.5} {Item:{id:"minecraft:dirt",count:1},PickupDelay:0}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await giveFor(site, structure, origin, { dirt: 8 });
    const r = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    const stone: string[] = [];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) {
      if (x === 1 && y === 1 && z === 1) continue;
      const name = site.bot.blockAt(new Vec3(box.x + x, box.y + y, box.z + z))?.name;
      if (name !== "stone") stone.push(`(${x},${y},${z}) ${name}`);
    }
    assert.deepEqual(stone, [], "the stone round the drop as it was");
    const inside = Object.values(site.bot.entities).filter((e) => e.name === "item" && e.position.distanceTo(new Vec3(box.x + 1.5, box.y + 1, box.z + 1.5)) < 1.5);
    assert.equal(inside.length, 1, "the drop still in its box");
  });
});
