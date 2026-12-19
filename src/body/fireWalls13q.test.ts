// Round 13q: no step out of a fire in the bot's own walls (wallFire.ts fireOutInWalls), the pure parts; 13q's review: the jump for
// the roof's block held while a shot comes (reflexes.ts jumpHeldBy, roofUpHeldBy). z12c-s7's walls at
// (-550, 68, 1564) by the blaze spawner (the fixture 13n2-z12c-s7-walls, its fires taken out, a fire set in the bot's cell as
// at -2.4 s): the line's way out of the fire (fireWayOut.ts wayOutOfFire) is a cell one up beyond the corner of its walls,
// whose jump lifts the body to 69.2 in its cell; a blaze strikes what is within 2 of it (the game's rule: the
// squared distance under 4), and the run's blaze over the south wall's top reached the body there, not at its feet.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { wayOutOfFire, type FireLookup } from "./fireWayOut";
import { readSite, siteLookup } from "./testing/siteFixture";
import type { Bot } from "mineflayer";
import { jumpHeldBy, roofUpHeldBy } from "./reflexes";
import { planWalls, type RoofStep } from "./walls";

const FEET = new Vec3(-550, 68, 1564);

/** The place at the death, its fires taken out, a fire in the bot's cell. */
function place(): FireLookup {
  const site = siteLookup(readSite("13n2-z12c-s7-walls"));
  return (p) => {
    if (p.equals(FEET)) return { name: "fire", boundingBox: "empty" };
    const b = site(p);
    return b && (b.name === "fire" || b.name === "soul_fire") ? { name: "air", boundingBox: "empty" } : b;
  };
}

test("z12c-s7's walls: closed on all eight cells, the line's way out of the fire one up beyond their corner", () => {
  const lookup = place();
  const plan = planWalls((x, y, z) => lookup(new Vec3(x, y, z)), FEET, [], (name) => REPLACEABLE.has(name));
  assert.equal(plan.why, "walled in already");
  const way = wayOutOfFire(lookup, { x: -549.5, y: 68, z: 1564.5 }, () => false);
  assert.ok(way, "a way out found");
  assert.deepEqual({ x: way.cell.x, y: way.cell.y, z: way.cell.z }, { x: -549, y: 69, z: 1565 }, "south-east, one up: past the corner of the east and south walls");
  assert.equal(way.cell.y - FEET.y, 1, "a jump");
});

test("a blaze strikes within 2: the run's blaze over the south wall's top reaches the body lifted to 69.2, not at its feet in its cell", () => {
  const blaze = { x: -549.3, y: 70, z: 1565.5 };
  const sq = (p: { x: number; y: number; z: number }): number => (p.x - blaze.x) ** 2 + (p.y - blaze.y) ** 2 + (p.z - blaze.z) ** 2;
  // The game's rule: a blow when the squared distance between the two is under 4.
  assert.ok(sq({ x: -549.5, y: 68, z: 1564.5 }) >= 4, "at its feet in its cell: no blow");
  assert.ok(sq({ x: -549.5, y: 69.2, z: 1564.3 }) < 4, "lifted to 69.2 (the run's first blow): a blow");
  // A blaze in the cell over the head, as at the second blow (-549.5, 70, 1564.7): at the feet still out of reach.
  const over = { x: -549.5, y: 70, z: 1564.7 };
  assert.ok((-549.5 - over.x) ** 2 + (68 - over.y) ** 2 + (1564.5 - over.z) ** 2 >= 4, "two over the feet: no blow");
});

// 13q's review (the drill's fix rep 2 on server 3: dead where the punch alone lived 3 of 3; no roof_up in 33 s, the guard's
// shield up against the fireballs again and again): the jump for the roof's block goes only where the guard would not have
// the shield up (reflexes.ts jumpHeldBy, roofUpHeldBy).
type FakeEntity = { id: number; name: string; position: Vec3; velocity: Vec3; health?: number };
function fakeBot(entities: FakeEntity[]): Bot {
  const self = { id: 1, name: "bot", position: new Vec3(-549.5, 68, 1564.5), velocity: new Vec3(0, 0, 0) };
  return { entity: self, entities: Object.fromEntries([self, ...entities].map((e) => [e.id, e])) } as unknown as Bot;
}
const STEP: RoofStep = { x: -549, y: 70, z: 1564, side: "east" };

test("the jump for the roof's block: held by a blaze near its path and by a fireball coming at the bot, not by one going away", () => {
  const blaze = (x: number, y: number, z: number): FakeEntity => ({ id: 2, name: "blaze", position: new Vec3(x, y, z), velocity: new Vec3(0, 0, 0) });
  assert.equal(jumpHeldBy(fakeBot([]), FEET), null, "nothing about: the jump");
  // The run's striker over the south wall's top: 1.4 from the jump's top.
  assert.match(jumpHeldBy(fakeBot([blaze(-549.3, 70.2, 1565.5)]), FEET) ?? "", /a blaze 1\.\d from the jump's path/);
  assert.equal(jumpHeldBy(fakeBot([blaze(-546.5, 71, 1568.5)]), FEET), null, "a blaze 5 off the jump's top: the jump");
  // The drill's hold on server 3 (2 of 6 fix reps with no roof): a blaze 2.7 from the jump's top, beyond the reach of 2 and its
  // half block of drift: the jump now.
  assert.equal(jumpHeldBy(fakeBot([blaze(-546.8, 69.25, 1564.5)]), FEET), null, "a blaze 2.7 off the jump's top: the jump");
  assert.match(jumpHeldBy(fakeBot([blaze(-547.2, 69.25, 1564.5)]), FEET) ?? "", /a blaze 2\.3 from the jump's path/);
  // Below the jump's top, level with its middle: the path's nearest point, not the top (2.42 off the path, 2.51 off the top).
  assert.match(jumpHeldBy(fakeBot([blaze(-547.08, 68.6, 1564.5)]), FEET) ?? "", /a blaze 2\.4 from the jump's path/);
  const coming = { id: 3, name: "small_fireball", position: new Vec3(-545.5, 70, 1564.5), velocity: new Vec3(-0.8, -0.3, 0) };
  assert.match(jumpHeldBy(fakeBot([coming]), FEET) ?? "", /a small_fireball coming at the bot/);
  const away = { ...coming, velocity: new Vec3(0.8, 0.3, 0) };
  assert.equal(jumpHeldBy(fakeBot([away]), FEET), null, "one going away: the jump");
});

test("the tick's roof_up: held while a shot comes (the guard's shield first), and where nothing holds a roof and no jump's block goes", () => {
  const coming = { id: 3, name: "small_fireball", position: new Vec3(-545.5, 70, 1564.5), velocity: new Vec3(-0.8, -0.3, 0) };
  assert.match(roofUpHeldBy(fakeBot([coming]), FEET, STEP, null) ?? "", /^the shield first: small_fireball coming/);
  assert.match(roofUpHeldBy(fakeBot([coming]), FEET, null, { x: -550, y: 70, z: 1564, state: "fill", open: ["east"], why: "" }) ?? "", /^the shield first/, "the roof from where it stands too");
  assert.equal(roofUpHeldBy(fakeBot([]), FEET, STEP, null), null, "a jump's block to put, nothing coming: roof_up");
  assert.equal(roofUpHeldBy(fakeBot([]), FEET, null, { x: -550, y: 70, z: 1564, state: "fill", open: ["east"], why: "" }), null, "the roof to put: roof_up");
  assert.match(roofUpHeldBy(fakeBot([]), FEET, null, null) ?? "", /nothing to hold a roof/);
});
