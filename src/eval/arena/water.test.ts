// The water arena without a server (6d): the lake's cells as laid, every drill's place and mobs in
// what the drill says they are in, the fills within the game's limit, the spawn out of sight of the
// water, and the scenario family.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findScenario } from "../scenarios";
import { cellAt, SEA_BED, SEA_TOP, SHORE_FEET, splitBox, WATER_DRILLS, WATER_LAYOUT, WATER_SPAWN, waterLayCommands, type WaterDrillName } from "./water";

const wet = (c: string | null): boolean => c === "water";
const open = (c: string | null): boolean => c === "air" || c === "light";

test("the lake: grass shores a block over the water's top, beaches one to three deep, the deep water 16 over the sea bed, walls round it", () => {
  for (const z of [1, 24, 46]) {
    assert.equal(cellAt({ x: 5, y: SEA_TOP, z }), "grass_block");
    assert.equal(cellAt({ x: 58, y: SEA_TOP, z }), "grass_block");
    assert.ok(open(cellAt({ x: 5, y: SHORE_FEET, z })));
    assert.equal(cellAt({ x: 10, y: SEA_TOP - 1, z }), "sand");
    assert.ok(wet(cellAt({ x: 10, y: SEA_TOP, z })));
    assert.equal(cellAt({ x: 12, y: SEA_TOP - 3, z }), "sand");
    for (let y = SEA_BED + 1; y <= SEA_TOP; y++) assert.ok(wet(cellAt({ x: 30, y, z })), `30 ${y} ${z}`);
    assert.equal(cellAt({ x: 30, y: SEA_BED, z }), "sand");
    assert.equal(cellAt({ x: 30, y: SEA_TOP + 1, z }), "air");
  }
  for (const [x, z] of [[0, 24], [63, 24], [30, 0], [30, 47]]) {
    for (let y = 2; y <= 31; y++) assert.equal(cellAt({ x, y, z }), "stone", `the wall at ${x} ${y} ${z}`);
  }
  // The water stays in: no water cell beside a box edge or over the shores.
  for (let x = 0; x <= 63; x++) for (let y = 0; y <= 40; y++) for (const z of [0, 47]) assert.ok(!wet(cellAt({ x, y, z })));
  assert.equal(cellAt({ x: 9, y: SEA_TOP, z: 24 }), "grass_block");
});

test("every drill: the bot where its drill says (deep, at the surface, on a shore), each drowned in the water", () => {
  for (const name of Object.keys(WATER_DRILLS) as WaterDrillName[]) {
    const d = WATER_DRILLS[name];
    const feet = cellAt(d.bot);
    const head = cellAt({ ...d.bot, y: d.bot.y + 1 });
    if (d.bot.y === SHORE_FEET) {
      assert.ok(open(feet) && open(head), `${name}: room on the shore`);
      assert.equal(cellAt({ ...d.bot, y: d.bot.y - 1 }), "grass_block", `${name}: on the grass`);
    } else if (d.bot.y === SEA_TOP) {
      assert.ok(wet(feet) && cellAt({ ...d.bot, y: d.bot.y + 1 }) === "air", `${name}: at the surface`);
    } else {
      assert.ok(wet(feet) && wet(head) && cellAt({ ...d.bot, y: d.bot.y - 1 }) === "sand", `${name}: on the sea bed under water`);
    }
    assert.ok(d.mobs.length > 0);
    for (const m of d.mobs) {
      assert.ok(wet(cellAt(m.at)), `${name}: the drowned at ${m.at.x} ${m.at.y} ${m.at.z} in the water`);
      const off = Math.hypot(m.at.x - d.bot.x, m.at.y - d.bot.y, m.at.z - d.bot.z);
      assert.ok(off >= 4 && off <= 14, `${name}: a drowned ${off.toFixed(1)} off`);
    }
    assert.ok(d.time === "day" || d.time === "midnight");
  }
  // The kinds the owner named: with tridents and without, one and several, deep, surface, shore, day and night, land near and far.
  const all = Object.values(WATER_DRILLS);
  assert.ok(all.some((d) => d.mobs.every((m) => m.trident)) && all.some((d) => d.mobs.every((m) => !m.trident)));
  assert.ok(all.some((d) => d.mobs.length === 1) && all.some((d) => d.mobs.length >= 3));
  assert.ok(all.some((d) => d.time === "day") && all.some((d) => d.time === "midnight"));
  const landOff = (d: (typeof all)[number]): number => Math.min(Math.abs(d.bot.x - 9), Math.abs(54 - d.bot.x));
  assert.ok(all.some((d) => d.bot.y < SEA_TOP && landOff(d) <= 10) && all.some((d) => d.bot.y === SEA_TOP && landOff(d) >= 20));
});

test("the fills: each within the game's limit of 32768 cells, the whole box in order", () => {
  for (const box of WATER_LAYOUT) {
    for (const b of splitBox(box)) {
      const n = (Math.abs(b.to.x - b.from.x) + 1) * (Math.abs(b.to.y - b.from.y) + 1) * (Math.abs(b.to.z - b.from.z) + 1);
      assert.ok(n <= 32768, `${box.why}: ${n}`);
    }
  }
  const cmds = waterLayCommands();
  assert.ok(cmds.length >= WATER_LAYOUT.length && cmds.length < 80, `${cmds.length} commands`);
  assert.match(cmds[0], /^fill 12000 40 12000 12063 100 /);
  assert.ok(cmds.some((c) => /minecraft:water replace minecraft:air$/.test(c)));
  assert.ok(cmds.some((c) => /minecraft:light\[level=15\] replace minecraft:air$/.test(c)));
});

test("the spawn after a death: on the west shore, behind its rock, out of sight from the water", () => {
  assert.ok(open(cellAt(WATER_SPAWN)) && cellAt({ ...WATER_SPAWN, y: WATER_SPAWN.y - 1 }) === "grass_block");
  // A line from a drowned's eyes at the surface by the beach to the bot's eyes at the spawn meets the rock.
  const from = { x: 12.5, y: SEA_TOP + 0.8, z: 24.5 };
  const to = { x: WATER_SPAWN.x + 0.5, y: WATER_SPAWN.y + 1.62, z: WATER_SPAWN.z + 0.5 };
  let blocked = false;
  for (let k = 1; k < 200; k++) {
    const p = { x: from.x + ((to.x - from.x) * k) / 200, y: from.y + ((to.y - from.y) * k) / 200, z: from.z + ((to.z - from.z) * k) / 200 };
    const c = cellAt({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
    if (c === "stone" || c === "grass_block") blocked = true;
  }
  assert.ok(blocked);
});

test("the water drills as scenarios: survive, the kit again at each respawn, the drill's time", () => {
  for (const name of Object.keys(WATER_DRILLS) as WaterDrillName[]) {
    const s = findScenario(`f2-drill-${name}`);
    assert.ok(s, name);
    assert.equal(s.survive, true);
    assert.equal(s.setup?.waterArena?.drill, name);
    assert.equal(s.setup?.time, WATER_DRILLS[name].time);
    assert.equal(s.setup?.rekitOnRespawn, true);
    assert.ok(s.setup?.commands?.some((c) => /weapon\.offhand with minecraft:shield/.test(c)));
    assert.match(String(s.goal), /east shore/);
  }
});
