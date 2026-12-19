// 7i: the two drownings of 2026-11-22 on their own blocks (testing/fixtures/sites/7i-*.json.gz, read from the
// servers' region files after the runs) and on worlds built in memory:
//   - z1p-s2 (64.4 min, full nether gear): the sea's top froze to ice in the cell of the head of a bot standing
//     on a pool's bottom; the game made it crawl, the eyes in the water under the ice, and the body read them in
//     the ice ("not under water"): ten drowning hurts and no reflex;
//   - z1q-s5 (9.1 min): the cook reflex's crafting table on the one dry step out of a pit, and "land 1 block
//     up" a step's top with one cell of room.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { DROWN_TYPE_ID, IN_WALL_TYPE_ID, unansweredAirHurts, type AirHurt } from "./airHurts";
import { eyeHeightAt, eyeWater, eyesInWater, losesAir } from "./breathing";
import { columnGround, landFrom, type LandCell } from "./landScan";
import { crawlBlock, headInWall, suffocates } from "./suffocation";
import { readSite, siteLookup } from "./testing/siteFixture";
import { floodRefusal, placeRefusal, stationRefusal, wayUpCells } from "./wayOut";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

type BlockAt = (p: Vec3) => Block | null;

/** Stone up to y 59, the cells given by "x,y,z", air elsewhere. */
function world(cells: Record<string, string>): BlockAt {
  return (p) => make(cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= 59 ? "stone" : "air"));
}

/** A pool two deep at y 60 and 61 over stone, 5 by 5 round (0, 0); `top` the cell of each column's top (y 61) or "water". */
function pool(top: (x: number, z: number) => string, extra: Record<string, string> = {}): BlockAt {
  const cells: Record<string, string> = {};
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      cells[`${x},60,${z}`] = "water";
      cells[`${x},61,${z}`] = top(x, z);
    }
  }
  return world({ ...cells, ...extra });
}

const botAt = (blockAt: BlockAt, feet: Vec3): Bot => ({ entity: { position: feet, height: 1.8 }, blockAt }) as unknown as Bot;

/** The z1p-s2 site as the run left it, rock outside its box. */
function z1p(): BlockAt {
  const inner = siteLookup(readSite("7i-z1p-ice"));
  return (p) => (inner(p) as unknown as Block | null) ?? make("stone");
}

test("ice suffocates (the game's default for a full box that blocks motion); glass and leaves do not", () => {
  for (const name of ["ice", "packed_ice", "blue_ice", "frosted_ice"]) assert.equal(suffocates(make(name)), true, name);
  for (const name of ["glass", "oak_leaves"]) assert.equal(suffocates(make(name)), false, name);
});

test("z1p-s2: the ice over the head on its own blocks: the line read the eyes in the ice, the game had them crawling in the water", () => {
  const blockAt = z1p();
  // Where the in_wall hurt (64.063) and the drowning hurts (64.198 to 64.364) found it.
  for (const feet of [new Vec3(-12731.7, 61, -7950.3), new Vec3(-12731.3, 61.2, -7950.3), new Vec3(-12731.4, 61.4, -7950.3)]) {
    assert.equal(blockAt(new Vec3(-12732, 62, -7951))?.name, "ice", "the sea's top frozen in the head's cell");
    // The line's reading: the eyes at 1.62, in the ice or over it: not in water.
    assert.equal(eyeWater(blockAt, feet).inWater, false, `the line at y ${feet.y}`);
    // The game's: no room to stand or crouch, the eyes 0.4 over the feet, in the water under the ice.
    assert.equal(eyeHeightAt(blockAt, feet), 0.4, `the crawl at y ${feet.y}`);
    const bot = botAt(blockAt, feet);
    assert.equal(eyesInWater(bot), true, `eyes in water at y ${feet.y}`);
    assert.equal(losesAir(bot), true, `loses air at y ${feet.y}`);
    // And free_head's look: the ice in the body's room over the feet in water.
    assert.ok(headInWall(bot)?.includes("ice"), `head block at y ${feet.y}: ${headInWall(bot)}`);
  }
  // Risen to 61.4 the eyes' cell is the air over the ice: only the body's room shows the ice.
  const high = botAt(blockAt, new Vec3(-12731.4, 61.4, -7950.3));
  assert.deepEqual(crawlBlock(high)?.cell, new Vec3(-12732, 62, -7951));
});

test("open water and a ceiling well over the head: the eyes stand at 1.62 as before", () => {
  const open = pool(() => "water");
  assert.equal(eyeHeightAt(open, new Vec3(0.5, 60, 0.5)), 1.62);
  assert.equal(headInWall(botAt(open, new Vec3(0.5, 60, 0.5))), null);
  // Afloat with the head out: no water at the eyes, no block in the body.
  const afloat = new Vec3(0.5, 60.6, 0.5);
  assert.equal(eyeHeightAt(open, afloat), 1.62);
  assert.equal(eyesInWater(botAt(open, afloat)), false);
  // Pressed up under a ceiling at 62 (the box's top touching it): still standing.
  const roofed = pool(() => "water", { "0,62,0": "stone" });
  assert.equal(eyeHeightAt(roofed, new Vec3(0.5, 60.2, 0.5)), 1.62);
});

test("a full block over the feet in water that does not suffocate (glass) holds the eyes under too; on dry land it is no trouble of free_head's", () => {
  const glass = pool((x, z) => (x === 0 && z === 0 ? "glass" : "water"));
  const bot = botAt(glass, new Vec3(0.5, 60, 0.5));
  assert.equal(eyeHeightAt(glass, bot.entity.position), 0.4);
  assert.ok(headInWall(bot)?.startsWith("glass at (0, 61, 0) over the feet in water"), String(headInWall(bot)));
  const dry = world({ "0,61,0": "glass" });
  assert.equal(headInWall(botAt(dry, new Vec3(0.5, 60, 0.5))), null);
});

test("no block into the body, nor over the head in the water up to the air; beside it, or on dry ground, as before", () => {
  const deep = pool(() => "water");
  const feet = new Vec3(0.5, 60, 0.5);
  const up = wayUpCells(deep, feet).map((c) => c.toString());
  assert.deepEqual(up, [new Vec3(0, 60, 0), new Vec3(0, 61, 0), new Vec3(0, 62, 0)].map((c) => c.toString()));
  assert.match(placeRefusal(deep, feet, { x: 0, y: 61, z: 0 }) ?? "", /own body/);
  assert.match(placeRefusal(deep, feet, { x: 0, y: 62, z: 0 }) ?? "", /way up to air/);
  assert.equal(placeRefusal(deep, feet, { x: 1, y: 61, z: 0 }), null, "beside the head");
  assert.equal(placeRefusal(deep, feet, { x: 0, y: 63, z: 0 }), null, "two over the water");
  // The box over two columns: both are its way up.
  const between = new Vec3(0.9, 60, 0.5);
  assert.match(placeRefusal(deep, between, { x: 1, y: 62, z: 0 }) ?? "", /way up/);
  // On dry ground: the body's cells only.
  const dry = world({});
  assert.equal(wayUpCells(dry, feet).length, 0);
  assert.equal(placeRefusal(dry, feet, { x: 0, y: 62, z: 0 }), null);
});

test("no station from the water: at a pool's bottom, afloat at a pit's top with the eyes in its air; on dry ground beside water it may", () => {
  const deep = pool(() => "water");
  assert.match(stationRefusal(deep, new Vec3(0.5, 60, 0.5), "furnace") ?? "", /in the water/);
  // z1q-s5 at 7.31 min: afloat, the feet's cell water, the eyes in the cell of air over the pit.
  const pit = world({ "0,60,0": "water", "0,61,0": "water" });
  assert.match(stationRefusal(pit, new Vec3(0.5, 61.3, 0.5), "crafting_table") ?? "", /in the water/);
  // Bobbed up out of it into the air over it: the feet's and the eyes' cells dry, the water under the feet (the
  // server test "craft" set its table down so with the first fix, which looked at the feet's and eyes' cells only).
  assert.match(stationRefusal(pit, new Vec3(0.5, 62.1, 0.5), "crafting_table") ?? "", /in the water/);
  // On the bank beside the pool.
  const bank = pool(() => "water", { "3,60,0": "stone", "3,61,0": "stone" });
  assert.equal(stationRefusal(bank, new Vec3(3.5, 62, 0.5), "furnace"), null);
});

/** The z1q-s5 site as the run left it, rock outside its box. */
function z1q(): (p: Vec3) => LandCell | null {
  const inner = siteLookup(readSite("7i-z1q-pit"));
  return (p) => (inner(p) as LandCell | null) ?? (make("stone") as unknown as LandCell);
}

test("z1q-s5: land is room for a body; the table's top and the steps under the dirt (one cell) are none", () => {
  const blockAt = z1q();
  assert.equal((blockAt(new Vec3(-3045, 47, -5454)) as LandCell).name, "crafting_table");
  // The line's answers to the model (7.49, 7.90, 8.70 min): one cell of room each, dirt over it.
  // (The scan goes on through them: under the pit's floor its columns open into the cave below.)
  assert.notEqual(columnGround(blockAt, -3045, -5454, 65, 5), 47, "the table's top under the dirt");
  assert.notEqual(columnGround(blockAt, -3044, -5453, 65, 5), 47, "the andesite step under the dirt");
  assert.notEqual(columnGround(blockAt, -3044, -5455, 65, 5), 47, "the cell the model dug, still one high");
  // The stair's dry steps beside the pit: two cells of room over andesite.
  assert.equal(columnGround(blockAt, -3045, -5453, 65, 5), 46);
  // From where it drowned the land is a real stand.
  const land = landFrom(blockAt, new Vec3(-3043.5, 45.2, -5454.7), 32, Date.now() + 5000);
  assert.ok(land, "land found");
  const p = land!.position;
  for (const dy of [0, 1]) assert.equal((blockAt(new Vec3(p.x, p.y + dy, p.z)) as LandCell).boundingBox, "empty", `room at ${JSON.stringify(p)} +${dy}`);
});

test("z1q-s5: from the pit, the dirt between the cave lake and the air over the pit is not dug; the one the model dug first is", () => {
  // The place as it was before the model's digs (8.31, 8.58 min) and the lake ran in.
  const after = z1q();
  const before: Record<string, string> = { "-3044,47,-5454": "air", "-3044,48,-5454": "air", "-3043,48,-5454": "dirt", "-3044,48,-5455": "dirt", "-3045,47,-5454": "air" };
  const blockAt: BlockAt = (p) => (before[`${p.x},${p.y},${p.z}`] ? make(before[`${p.x},${p.y},${p.z}`]) : (after(p) as unknown as Block | null));
  const feet = new Vec3(-3043.5, 45.6, -5453.7);
  assert.match(floodRefusal(blockAt, feet, { x: -3043, y: 48, z: -5454 }) ?? "", /lets the water at \(-3042, 48, -5454\) into the air over the bot's head at \(-3044, 48, -5454\)/);
  assert.equal(floodRefusal(blockAt, feet, { x: -3044, y: 48, z: -5455 }), null, "no water beside it");
  // Out of the water the same block is the bot's to dig.
  assert.equal(floodRefusal(blockAt, new Vec3(-3045.5, 47, -5452.5), { x: -3043, y: 48, z: -5454 }), null);
});

test("the watchdog's look: two drowning hurts in 3 s with no air reaction, not one, not older ones, not while one runs", () => {
  assert.equal(DAMAGE_TYPES[DROWN_TYPE_ID], "drown");
  assert.equal(DAMAGE_TYPES[IN_WALL_TYPE_ID], "in_wall");
  const t = 100000;
  const hurts: AirHurt[] = [{ t: t - 1000, kind: "drown" }, { t, kind: "drown" }];
  const none = { drown: 0, in_wall: 0 };
  const idle = { drown: false, in_wall: false };
  assert.deepEqual(unansweredAirHurts(hurts, t, none, idle), { kind: "drown", count: 2 });
  assert.equal(unansweredAirHurts(hurts.slice(1), t, none, idle), null, "one hurt");
  assert.equal(unansweredAirHurts(hurts, t + 2500, none, idle), null, "the first out of the window");
  assert.equal(unansweredAirHurts(hurts, t, { drown: t - 500, in_wall: 0 }, idle), null, "the first before the last air reaction");
  assert.equal(unansweredAirHurts(hurts, t, none, { drown: true, in_wall: false }), null, "the air reaction under way");
  assert.deepEqual(unansweredAirHurts([{ t: t - 400, kind: "in_wall" }, { t, kind: "in_wall" }], t, none, idle), { kind: "in_wall", count: 2 });
});
