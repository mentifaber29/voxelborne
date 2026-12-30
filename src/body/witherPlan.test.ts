// Round wither1 (docs/phases/wither1.md): the pure half of mc.fightWither (witherPlan.ts), the kit's count and the phase.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { standsIn } from "./golemBuild";
import { planAt, type GolemCell, type GolemCellKind } from "./golemPlan";
import { missingForWither } from "./witherFight";
import { boxInLine } from "./vanilla";
import { Vec3 } from "vec3";
import { cellAt, hiddenBehind, planRoom, ROOM, ROOM_FOR_TWO, roomAt, siteRefusal, soulOf, type Cell, type RockAt, wayCells } from "./witherPlan";
import { setWitherPhase, witherPhase, witherPhaseKnobs } from "./witherPhase";

const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;
const STAND = { x: 0, y: -30, z: 0 };
const EAST = { x: 1, z: 0 };
const rock: RockAt = () => "rock";

test("wither1: the room's cells, the doorway and the T are where the drawing has them, whichever way it faces", () => {
  for (const d of [EAST, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }]) {
    const r = roomAt(STAND, d);
    const inRoom = new Set(r.room.map(key));
    assert.equal(inRoom.size, ROOM.deep * (2 * ROOM.half + 1) * ROOM.high);
    for (const c of [...r.soul, ...r.skulls, ...r.golems, r.summonFrom]) assert.ok(inRoom.has(key(c)), `${key(c)} in the room`);
    for (const c of [r.sill, r.window, r.stand, ...r.niche]) assert.ok(!inRoom.has(key(c)), `${key(c)} outside it`);
    // The T: a foot, the body over it, an arm to each side of the body, a skull over each of the three, the middle one last.
    const [foot, body, a, b] = r.soul;
    assert.deepEqual([body.y - foot.y, a.y - foot.y, b.y - foot.y], [1, 1, 1]);
    assert.equal(Math.abs(a.x - b.x) + Math.abs(a.z - b.z), 2);
    assert.deepEqual(r.skulls[2], { ...body, y: body.y + 1 });
    assert.ok(!r.soul.some((c) => c.y === foot.y && c !== foot), "air beside the foot");
  }
});

test("wither1: the iron golem's own T fits into the room beside the wither's, on the place asked for", () => {
  for (const size of [ROOM, { deep: 4, half: 3, high: 4 }, { deep: 5, half: 1, high: 4 }]) {
    const r = roomAt(STAND, EAST, size);
    const open = new Set([...r.room, r.sill, r.window, r.stand, { ...r.stand, y: r.stand.y + 1 }].map(key));
    const soul = new Set(r.soul.map(key));
    const kindAt = (c: GolemCell): GolemCellKind => (soul.has(key(c)) ? "full" : open.has(key(c)) ? "air" : "full");
    const plans = [EAST, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }].map((d) => planAt(kindAt, r.golems[0], d)).filter((p) => !("why" in p));
    assert.ok(plans.length > 0, JSON.stringify(size));
  }
});

test("wither1: two golems' iron laid side by side in the room for two, neither in the other's way nor in the wither's", () => {
  const r = roomAt(STAND, EAST, ROOM_FOR_TWO);
  assert.equal(r.golems.length, 2);
  const open = new Set([...r.room, r.sill, r.window, r.stand, { ...r.stand, y: r.stand.y + 1 }].map(key));
  const full = new Set([...r.soul, ...r.skulls].map(key));
  const iron = new Set<string>();
  const kindAt = (c: GolemCell): GolemCellKind => (iron.has(key(c)) ? "iron" : full.has(key(c)) || !open.has(key(c)) ? "full" : "air");
  const back = { x: -1, z: 0 };
  const [a, b] = r.golems.map((g) => planAt(kindAt, g, back));
  assert.ok(!("why" in a) && !("why" in b));
  for (const c of a.iron) iron.add(key(c));
  const second = planAt(kindAt, r.golems[1], back);
  assert.ok(!("why" in second), "the second with the first's iron lying");
  assert.equal(second.iron.length, 4);
  const again = planAt(kindAt, r.golems[0], back);
  assert.ok(!("why" in again));
  assert.equal(again.iron.length, 0, "the first then wants its head alone");
});

test("wither1: a room only in rock with nothing open and nothing loose round it; the nearest place that has that", () => {
  assert.equal(siteRefusal(rock, STAND, EAST), null);
  const but = (cell: Cell, kind: "air" | "bad"): RockAt => (c) => (key(c) === key(cell) ? kind : "rock");
  assert.match(siteRefusal(but(cellAt(STAND, EAST, 4, 0, -2), "bad"), STAND, EAST) ?? "", /water, lava/, "lava two under the floor");
  assert.match(siteRefusal(but(cellAt(STAND, EAST, 3, ROOM.half + 2, 1), "air"), STAND, EAST) ?? "", /a cave beside it/);
  assert.equal(siteRefusal(but(cellAt(STAND, EAST, 3, 1, 1), "air"), STAND, EAST), null, "air inside the room is no harm");
  assert.match(siteRefusal(but(cellAt(STAND, EAST, 0, 0, -1), "air"), STAND, EAST) ?? "", /no floor/);

  const here = planRoom(rock, STAND);
  assert.ok(!("why" in here));
  assert.deepEqual(here.stand, STAND, "where the bot is, with rock all round");
  // Lava to the east: another way, or another stand.
  const eastLava: RockAt = (c) => (c.x > 3 ? "bad" : "rock");
  const other = planRoom(eastLava, STAND);
  assert.ok(!("why" in other));
  assert.ok(other.room.every((c) => c.x <= 1), "two blocks of rock between the room and the lava");
  // Lava farther off: a place 16 from it goes before the bot's own spot 6 from it.
  const lava = [{ x: 6, y: -30, z: 0 }];
  const off = planRoom(rock, STAND, ROOM, 16, lava);
  assert.ok(!("why" in off) && Math.hypot(off.stand.x - 6, off.stand.z) >= 16, JSON.stringify("why" in off ? off : off.stand));
  const none = planRoom(() => "air", STAND);
  assert.ok("why" in none);
});

test("wither1: no line from the wither's eyes to the bot's through the window while it is near", () => {
  assert.equal(hiddenBehind(3, 1.2), true, "right over the wall");
  assert.equal(hiddenBehind(3, 4.5), true);
  assert.equal(hiddenBehind(3, 8), false);
});

test("wither1: what is short, by item: skulls, soul sand, a golem's iron and head, the ingots to mend with", () => {
  const whole = { soul_sand: 4, wither_skeleton_skull: 3, iron_block: 4, carved_pumpkin: 1, iron_ingot: 16 };
  assert.deepEqual(missingForWither(whole, 1, 16), {});
  assert.deepEqual(missingForWither({ ...whole, milk_bucket: 1 }, 1, 16, 2), { milk_bucket: 1 }, "on hard milk too");
  assert.deepEqual(missingForWither({ ...whole, soul_sand: 0, soul_soil: 4 }, 1, 16), {}, "soul soil does as well");
  assert.equal(soulOf({ soul_sand: 2, soul_soil: 2 }), null, "four of one kind");
  assert.deepEqual(missingForWither({}, 1, 16), { soul_sand: 4, wither_skeleton_skull: 3, iron_ingot: 52, carved_pumpkin: 1 });
  assert.deepEqual(missingForWither({ ...whole, iron_block: 0, iron_ingot: 52 }, 1, 16), {}, "the golem's blocks out of ingots, the mending ones left");
  assert.deepEqual(missingForWither({ ...whole, iron_block: 0 }, 1, 16), { iron_ingot: 36 });
  assert.deepEqual(missingForWither(whole, 2, 16), { iron_ingot: 36, carved_pumpkin: 1 });
  assert.deepEqual(missingForWither({ ...whole, carved_pumpkin: 0, pumpkin: 1, shears: 1 }, 1, 16), {}, "a pumpkin carved in place");
});

test("wither1: the phase holds for the bot it is set for, until it is cleared; the knob off: never", () => {
  const bot = {};
  assert.equal(witherPhase(bot), false);
  setWitherPhase(bot, true);
  assert.equal(witherPhase(bot), true);
  assert.equal(witherPhase({}), false);
  witherPhaseKnobs.standBack = false;
  try {
    assert.equal(witherPhase(bot), false);
  } finally {
    witherPhaseKnobs.standBack = true;
  }
  setWitherPhase(bot, false);
  assert.equal(witherPhase(bot), false);
});

test("wither1: the way opened for a golem that stands still: 3 wide, 4 high, from the old floor's height when it stands in the hole", () => {
  const cells = wayCells({ x: 0.5, y: -31, z: 0.5 }, { x: 6.5, y: -29, z: 0.5 }, -30);
  assert.deepEqual([Math.min(...cells.map((c) => c.y)), Math.max(...cells.map((c) => c.y))], [-30, -27]);
  assert.deepEqual([Math.min(...cells.map((c) => c.z)), Math.max(...cells.map((c) => c.z))], [-1, 1]);
  assert.deepEqual([Math.min(...cells.map((c) => c.x)), Math.max(...cells.map((c) => c.x))], [-1, 3]);
  assert.equal(cells[0].y, -30);
  // In the tunnel, from its own feet.
  assert.equal(Math.min(...wayCells({ x: 0.5, y: -29, z: 0.5 }, { x: 0.5, y: -28, z: 9 }, -30).map((c) => c.y)), -29);
});

test("wither1: no block is clicked through a golem", () => {
  const golem = { position: new Vec3(3, 0, 0), width: 1.4, height: 2.7 };
  assert.equal(boxInLine(golem, new Vec3(0, 1.62, 0), new Vec3(5, 1, 0)), true);
  assert.equal(boxInLine(golem, new Vec3(0, 1.62, 0), new Vec3(2, 1, 0)), false, "a block before it");
  assert.equal(boxInLine(golem, new Vec3(0, 1.62, 0), new Vec3(4, 3.5, 0)), false, "over it");
});

test("wither1: no room under a cave: six blocks of rock over the roof, four under the floor", () => {
  const stand = { x: 0, y: -30, z: 0 };
  const into = { x: 1, z: 0 };
  const cave = (over: number): RockAt => (c) => (c.y === stand.y + ROOM.high + over && c.x === 3 && c.z === 0 ? "air" : "rock");
  assert.match(String(siteRefusal(cave(0), stand, into)), /a cave beside it/);
  assert.match(String(siteRefusal(cave(5), stand, into)), /a cave beside it/);
  assert.equal(siteRefusal(cave(6), stand, into), null);
  const pit = (under: number): RockAt => (c) => (c.y === stand.y - under && c.x === 3 && c.z === 0 ? "air" : "rock");
  assert.match(String(siteRefusal(pit(4), stand, into)), /a cave beside it/);
  assert.equal(siteRefusal(pit(5), stand, into), null);
});

test("wither1: a place away from caves goes before a nearer one beside them", () => {
  // Everything from x 8 on is a cave.
  const cave: RockAt = (c) => (c.x >= 8 && c.y >= -36 ? "air" : "rock");
  const room = planRoom(cave, { x: 0, y: -30, z: 0 });
  assert.ok(!("why" in room) && room.stand.x <= -3, JSON.stringify("why" in room ? room : room.stand));
  const solid = planRoom(() => "rock", { x: 0, y: -30, z: 0 });
  assert.ok(!("why" in solid) && Math.abs(solid.stand.x) + Math.abs(solid.stand.z) === 0, "no cave: the bot's own place");
});

test("wither1: a stand no walk led to is left out, and what is round it", () => {
  const next = planRoom(() => "rock", { x: 0, y: -30, z: 0 }, undefined, undefined, [], [{ x: 0, y: -30, z: 0 }]);
  assert.ok(!("why" in next) && Math.max(Math.abs(next.stand.x), Math.abs(next.stand.y + 30), Math.abs(next.stand.z)) === 5, JSON.stringify("why" in next ? next : next.stand));
});

test("a cell of the golem's T: a creature in it is in the way, an item or an orb lying there is not", () => {
  const cell = { x: 0, y: 0, z: 0 };
  const at = (type: string, name: string): Bot => ({ entity: {}, entities: { 7: { type, name, width: 0.25, height: 0.25, position: { x: 0.5, y: 0, z: 0.5 } } } }) as unknown as Bot;
  assert.equal(standsIn(at("hostile", "zombie"), cell), true);
  assert.equal(standsIn(at("other", "oak_boat"), cell), true);
  assert.equal(standsIn(at("other", "item"), cell), false, "what the digging left lying");
  assert.equal(standsIn(at("other", "experience_orb"), cell), false);
});
