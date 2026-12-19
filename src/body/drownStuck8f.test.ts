// 8f: the death of z2c-s7 (42.1 min, "slain by Drowned" at (-16256, 26, 13180)) on its own blocks (the fixture
// 8f-z2c-stair, read from server 7's region file after the run) and on worlds built in memory: the stair that dug its own
// way back up out from under itself (descend.ts wayBackUnder), the dig of the stair's seal refused from the hole
// (wayOut.ts floodRefusal, airStaysOver), the way out of the hole by the water let up a cell (swim.ts riseToBank), and
// the cornered flight (waterThreats.ts corneredBy).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { wayBackUnder } from "./descend";
import { riseToBank, underSeaBed } from "./swim";
import { readSite, siteLookup } from "./testing/siteFixture";
import { CORNER_NO_GAIN, corneredBy } from "./waterThreats";
import { airOverHead, airStaysOver, floodRefusal } from "./wayOut";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(state: string): Block {
  let b = cache.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    cache.set(state, b);
  }
  return b;
}

type BlockAt = (p: Vec3) => Block | null;
const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/** The run's place, with cells changed (as "x,y,z": block state), stone outside the box. */
function place(changes: Record<string, string> = {}): BlockAt {
  const inner = siteLookup(readSite("8f-z2c-stair"));
  return (p) => {
    const c = changes[key(p)];
    if (c) return make(c);
    return (inner(p) as unknown as Block | null) ?? make("stone");
  };
}

/** The place at 38.5 min: the model's cobblestone of 41.92 not yet set (water), the reflex's pocket not yet dug (stone). */
const AT_38_5 = { "-16256,27,13180": "water[level=0]", "-16256,28,13180": "stone" };
/** The run's spot in the hole (38.4 to 41.3 min). */
const SPOT = new Vec3(-16255.5, 27.2, 13179.5);

test("the fixture is the run's place: the hole at the stair's foot over the aquifer, the seal, the stair's broken step", () => {
  const at = place();
  const name = (x: number, y: number, z: number): string => at(new Vec3(x, y, z))?.name ?? "?";
  // The hole: three cells of air over the water's top at (-16256, 27, 13179); stone over them.
  assert.deepEqual([27, 28, 29, 30, 31].map((y) => name(-16256, y, 13179)), ["water", "air", "air", "air", "stone"]);
  // The stair's seal under its lowest dry step, a source beside it east, the aquifer north.
  assert.equal(name(-16256, 28, 13178), "cobblestone");
  assert.equal(name(-16255, 28, 13178), "water");
  assert.equal(name(-16256, 28, 13177), "water");
  assert.deepEqual([29, 30].map((y) => name(-16256, y, 13178)), ["air", "air"]);
  // The step one up from it north, (-16256, 30, 13177) on stone; the stair's step over that at (-16256, 31, 13178)
  // lost its floor to the turn south: (-16256, 30, 13178) is air.
  assert.equal(name(-16256, 29, 13177), "stone");
  assert.equal(name(-16256, 30, 13178), "air");
  // The model's cobblestone of 41.92 min at (-16256, 27, 13180).
  assert.equal(name(-16256, 27, 13180), "cobblestone");
  // Every cell at the water's top round the hole is water: no floor to dig a step over, no bank to click on.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1]]) assert.equal(name(-16256 + dx, 27, 13179 + dz), "water", `${dx},${dz}`);
});

test("descend: a step the way the stair came digs the floor of its last step (z2c-s7 at (-16256, 30, 13177)); the sides do not", () => {
  // The place before the stair's last steps (docs/phases/8f.md section 1): its cells from the turn on stone again.
  const before = place({
    ...AT_38_5,
    "-16256,28,13178": "water[level=0]",
    "-16256,30,13178": "stone",
    "-16256,29,13178": "stone",
    "-16256,30,13179": "stone",
    "-16256,29,13179": "stone",
    "-16256,28,13179": "stone",
    "-16257,30,13178": "stone",
    "-16257,29,13178": "stone"
  });
  const nameAt = (p: Vec3): string | undefined => before(p)?.name;
  const feet = new Vec3(-16256, 30, 13177);
  // The stair came down north: its steps (-16256, 32, 13179), (-16256, 31, 13178), here.
  const stair = [new Vec3(-16256, 32, 13179), new Vec3(-16256, 31, 13178), feet];
  const cameBy = (c: Vec3): boolean => stair.some((s) => s.equals(c));
  const south = wayBackUnder(nameAt, feet, new Vec3(0, 0, 1), cameBy);
  assert.match(south ?? "", /\(-16256, 30, 13178\) is the floor of the step one up at \(-16256, 31, 13178\), the way back up the stair/);
  for (const dir of [new Vec3(0, 0, -1), new Vec3(1, 0, 0), new Vec3(-1, 0, 0)]) assert.equal(wayBackUnder(nameAt, feet, dir, cameBy), null, `${dir}`);
  // A stand one up the bot never stood on (a ledge in a cave) is no way back.
  assert.equal(wayBackUnder(nameAt, feet, new Vec3(0, 0, 1), () => false), null);
  // On a straight stair in rock every direction but the way back is open to it.
  const rock = (cells: Record<string, string>): ((p: Vec3) => string) => (p) => cells[key(p)] ?? "stone";
  const straight = rock({ "0,10,0": "air", "0,11,0": "air", "0,12,0": "air", "0,9,1": "air", "0,10,1": "air", "0,11,1": "air" });
  const steps = [new Vec3(0, 10, 0), new Vec3(0, 9, 1)];
  const by = (c: Vec3): boolean => steps.some((s) => s.equals(c));
  assert.match(wayBackUnder(straight, new Vec3(0, 9, 1), new Vec3(0, 0, -1), by) ?? "", /floor of the step one up at \(0, 10, 0\)/);
  assert.equal(wayBackUnder(straight, new Vec3(0, 9, 1), new Vec3(0, 0, 1), by), null);
});

test("floodRefusal (z2c-s7, 38.94 and 41.27 min): the seal and the stone beside it are dug from the hole, the air goes on two cells over them", () => {
  const at = place(AT_38_5);
  // The air over the head: the hole's three cells.
  assert.deepEqual(airOverHead(at, SPOT).map((c) => c.y), [28, 29, 30]);
  assert.equal(airStaysOver(airOverHead(at, SPOT), 28), true);
  // The line refused both: "lets the water at (-16255, 28, 13178) into the air over the bot's head at (-16256, 28, 13179)".
  assert.equal(floodRefusal(at, SPOT, { x: -16256, y: 28, z: 13178 }), null);
  assert.equal(floodRefusal(at, SPOT, { x: -16255, y: 28, z: 13179 }), null);
  // The hole one cell high (stone over its first cell of air): the water would take the air; refused as before.
  const low = place({ ...AT_38_5, "-16256,29,13179": "stone" });
  assert.equal(airStaysOver(airOverHead(low, SPOT), 28), false);
  assert.match(floodRefusal(low, SPOT, { x: -16256, y: 28, z: 13178 }) ?? "", /lets the water at \(-16255, 28, 13178\) into the air over the bot's head at \(-16256, 28, 13179\)/);
  // Two cells of air, the second its last: the head would not fit over the new water; refused.
  const two = place({ ...AT_38_5, "-16256,30,13179": "stone" });
  assert.notEqual(floodRefusal(two, SPOT, { x: -16256, y: 28, z: 13178 }), null);
});

test("riseToBank (z2c-s7, 38.5 min): from the hole, the stair's seal dug lets the water up to the bank at (-16257, 29, 13178)", async () => {
  const at = place(AT_38_5);
  const toward = { x: -16255.5, y: 29, z: 13178.5 };
  const rise = await riseToBank(at, SPOT, toward);
  assert.ok(rise, "a rise");
  assert.equal(key(rise!.dig), "-16256,28,13178");
  assert.equal(rise!.top, 27);
  assert.equal(key(rise!.stand), "-16257,29,13178");
  // Not the stone east of the hole's air, though a source is beside it too: the cell would hold a flow (one source
  // beside it), its top too low for the climb onto the step's cobblestone.
  assert.notEqual(key(rise!.dig), "-16255,28,13179");
  // The hole one cell high: no air left over the risen water: none.
  assert.equal(await riseToBank(place({ ...AT_38_5, "-16256,29,13179": "stone" }), SPOT, toward), null);
  // No source behind the seal (its east cell stone, the aquifer north stone): it would let no water in: none.
  assert.equal(await riseToBank(place({ ...AT_38_5, "-16255,28,13178": "stone", "-16256,28,13177": "stone" }), SPOT, toward), null);
  // No bank level with the risen water (the cells the place-walk dug at (-16257, 29 and 30, 13178) stone): none.
  assert.equal(await riseToBank(place({ ...AT_38_5, "-16257,29,13178": "stone", "-16257,30,13178": "stone" }), SPOT, toward), null);
  // Not in water: none.
  assert.equal(await riseToBank(at, new Vec3(-16255.5, 29, 13178.5), toward), null);
});

test("corneredBy: in the water with a drowned at hand and the flight standing still or getting nowhere; never on land, never with none at hand", () => {
  assert.equal(corneredBy({ botInWater: true, atHand: 1, stalled: true, moved: 3 }), true);
  assert.equal(corneredBy({ botInWater: true, atHand: 1, stalled: false, moved: 0.4 }), true, "the legs got it nowhere (z2c-s7)");
  assert.equal(corneredBy({ botInWater: true, atHand: 1, stalled: false, moved: CORNER_NO_GAIN + 0.5 }), false, "it got away: away, as the owner's rule");
  assert.equal(corneredBy({ botInWater: true, atHand: 0, stalled: true, moved: 0 }), false, "none at hand: the flight goes on");
  assert.equal(corneredBy({ botInWater: false, atHand: 2, stalled: true, moved: 0 }), false, "on land: a zombie, the defend reflex's");
});

test("underSeaBed from below the ground over the target (z2c-s7, 38.19 and 38.78 min): no dive down through the sea over it", () => {
  // The 4o world: the sea from 41 to 62 over stone, a room (air) at 10 to 12; the target in the room.
  const world = (p: Vec3): Block => {
    if (p.y >= 10 && p.y <= 12 && Math.abs(p.z) <= 1) return make("air");
    if (p.y <= 40) return make("stone");
    return make(p.y <= 62 ? "water[level=0]" : "air");
  };
  const room = new Vec3(0, 11, 0);
  assert.equal(underSeaBed(world, room), true);
  assert.equal(underSeaBed(world, room, { x: 0.5, y: 55, z: 0.5 }), true, "from the sea over it: the dive");
  // 12e: from the ground's first cell over the room, under the sea's bottom (41): no dive either (a way down into the sea
  // from under it is none); from the sea bed's own height on, the dive.
  assert.equal(underSeaBed(world, room, { x: 0.5, y: 13, z: 0.5 }), false, "from the ground's first cell over the room, under the sea's bottom");
  assert.equal(underSeaBed(world, room, { x: 0.5, y: 40, z: 0.5 }), true, "from the sea bed's height");
  assert.equal(underSeaBed(world, room, { x: 0.5, y: 10, z: 1.5 }), false, "from the room itself: a walk");
  // z2c-s7: the stair's dry step at y 29, its air to 33, rock from 34, a pond over it from y 51; the bot under it at 27.
  const stair = (p: Vec3): Block => make(p.y >= 29 && p.y <= 33 ? "air" : p.y >= 51 && p.y <= 62 ? "water[level=0]" : p.y > 62 ? "air" : "stone");
  assert.equal(underSeaBed(stair, new Vec3(-16256, 29, 13178), { x: -16255.5, y: 27.2, z: 13179.5 }), false);
});

test("12e: underSeaBed from a room beside the target's, under an aquifer in the rock over both (the seed's stronghold at (5648, 768)): a walk", () => {
  // The corridor (air) at y 4 to 6 under x 0, its ceiling at 7, rock to 11, an aquifer's water at 12 to 16, rock over it;
  // the room beside it (x 5) at y 7 to 9: the bot there, its feet at the corridor's ceiling height.
  const world = (p: Vec3): Block => {
    if (p.x === 0 && p.y >= 4 && p.y <= 6) return make("air");
    if (p.x === 5 && p.y >= 7 && p.y <= 9) return make("air");
    if (p.x === 0 && p.y >= 12 && p.y <= 16) return make("water[level=0]");
    return make("stone");
  };
  const corridor = new Vec3(0, 4, 0);
  assert.equal(underSeaBed(world, corridor, { x: 5.5, y: 7, z: 0.5 }), false, "the 12e base arm's 6 failed walks: dives");
  assert.equal(underSeaBed(world, corridor, { x: 0.5, y: 14, z: 0.5 }), true, "from in the water over it: the dive");
});
