// Round 23a (docs/phases/23a.md): the floating floor's rules (floatingFloor.ts) and the way off one (floatingStep.ts), the
// owner's words of 2026-12-07 after z23c: no block placed and none dug beside such a block while standing on it, off it at once,
// never frozen by the rule.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FLOAT_COST, floatingAt, floatingDigCost, floatingDigRefusal, floatingFloorAt, floatingFloorKnobs, floatingPlaceCost, floatingPlaceRefusal, floatingRuleLifted, liftFloatingRule } from "./floatingFloor";
import { wayOffFloating } from "./floatingStep";

type Info = { name: string; boundingBox: string };
const EMPTY = /air|lava|water|fire|grass|fern|vine|snow$/;
const block = (name: string): Info => ({ name, boundingBox: EMPTY.test(name) ? "empty" : "block" });

/** A world of `cells` ("x,y,z" -> name) over air; stone at y 50 and under. */
const world = (cells: Record<string, string>) => (p: Vec3): Info => block(cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= 50 ? "stone" : "air"));
/** A band of gravel at y 60, x 0 to 4, z 0 to 8, over air down to the stone at 50; stone rims at x -1 and x 5 from 50 to 60. */
function band(extra: Record<string, string> = {}): Record<string, string> {
  const cells: Record<string, string> = {};
  for (let z = -2; z <= 10; z++) {
    for (let y = 51; y <= 60; y++) {
      cells[`-1,${y},${z}`] = "stone";
      cells[`5,${y},${z}`] = "stone";
    }
    for (let x = 0; x <= 4; x++) if (z >= 0 && z <= 8) cells[`${x},60,${z}`] = "gravel";
  }
  return { ...cells, ...extra };
}

afterEach(() => {
  floatingFloorKnobs.noPlace = true;
  floatingFloorKnobs.noDig = true;
  floatingFloorKnobs.stepOff = true;
});

test("23a: floatingAt: a falling block over a free cell, a stack over one, not one over a block", () => {
  const at = (cells: Record<string, string>, y: number): boolean => floatingAt(world(cells), new Vec3(0, y, 0));
  assert.equal(at({ "0,60,0": "gravel" }, 60), true, "gravel over air");
  assert.equal(at({ "0,60,0": "sand", "0,59,0": "short_grass" }, 60), true, "sand over a plant: the plant is replaced");
  assert.equal(at({ "0,60,0": "gravel", "0,59,0": "water" }, 60), true, "gravel over water falls into it");
  assert.equal(at({ "0,60,0": "gravel", "0,59,0": "sand", "0,58,0": "red_concrete_powder" }, 60), true, "a stack over air falls as one");
  assert.equal(at({ "0,60,0": "gravel", "0,59,0": "netherrack" }, 60), false, "a block under it holds it");
  assert.equal(at({ "0,60,0": "gravel", "0,59,0": "gravel", "0,58,0": "stone" }, 60), false, "a stack on stone holds");
  assert.equal(at({ "0,60,0": "netherrack" }, 60), false, "netherrack does not fall");
  assert.equal(at({ "0,60,0": "soul_sand" }, 60), false, "soul sand does not fall");
});

test("23a: floatingFloorAt: the first block under each column of the box, a jump's top included", () => {
  const w = world(band());
  assert.deepEqual(floatingFloorAt(w, { x: 2.5, y: 61, z: 4.5 }), { cell: new Vec3(2, 60, 4), name: "gravel" }, "on the band");
  assert.deepEqual(floatingFloorAt(w, { x: 2.5, y: 62.2, z: 4.5 })?.cell, new Vec3(2, 60, 4), "in a jump over it (1.2 up)");
  assert.equal(floatingFloorAt(w, { x: -0.5, y: 61, z: 4.5 }), null, "on the stone rim");
  assert.deepEqual(floatingFloorAt(w, { x: -0.2, y: 61, z: 4.5 })?.cell, new Vec3(0, 60, 4), "the box over the band's edge by 0.1");
  assert.equal(floatingFloorAt(w, { x: 2.5, y: 64.5, z: 4.5 }), null, "high over it: no floor within 3");
});

test("23a: the planner's prices: a placement at a floating block or set from one, a dig beside one", () => {
  const w = world(band());
  // A tower's block over the band, a bridge's beside it, a step's from it (the cell beside over the band's gravel).
  assert.equal(floatingPlaceCost(w, new Vec3(2, 61, 4)), FLOAT_COST, "a tower's block on the gravel");
  assert.equal(floatingPlaceCost(w, new Vec3(-2, 60, 4)), 0, "beside the stone rim: nothing floating beside it");
  assert.equal(floatingPlaceCost(w, new Vec3(2, 60, 9)), FLOAT_COST, "a bridge's block beside the band's end");
  assert.equal(floatingPlaceCost(w, new Vec3(2, 61, 9)), FLOAT_COST, "a step up beside a stand on the band");
  assert.equal(floatingPlaceCost(w, new Vec3(2, 59, 4)), 0, "under the gravel: it holds it");
  assert.equal(floatingPlaceCost(w, new Vec3(-1, 62, 4)), 0, "on the rim's top, away from the band");
  assert.equal(floatingDigCost(w, new Vec3(5, 60, 4)), FLOAT_COST, "the rim's stone beside the band");
  assert.equal(floatingDigCost(w, new Vec3(2, 60, 4)), FLOAT_COST, "the band's own gravel beside more of it");
  assert.equal(floatingDigCost(w, new Vec3(7, 60, 4)), 0, "stone away from it");
  // A lone floating gravel with no falling block beside it: its dig moves nothing else.
  assert.equal(floatingDigCost(world({ "0,60,0": "gravel" }), new Vec3(0, 60, 0)), 0);
});

/** A bot as the refusals read it. */
function fakeBot(cells: Record<string, string>, at: { x: number; y: number; z: number }, held: string, opts: { onGround?: boolean; vy?: number } = {}): Bot {
  const w = world(cells);
  return {
    entity: { position: new Vec3(at.x, at.y, at.z), onGround: opts.onGround ?? true, velocity: new Vec3(0, opts.vy ?? 0, 0) },
    blockAt: (p: Vec3) => w(p),
    heldItem: { name: held },
    registry: { blocksByName: { cobblestone: {}, netherrack: {}, torch: {} } }
  } as unknown as Bot;
}

test("23a: the body's refusals: standing or in a jump on the band, not in a fall, not a boat, lifted for a reaction", async () => {
  const cells = band();
  assert.match(floatingPlaceRefusal(fakeBot(cells, { x: 2.5, y: 61, z: 4.5 }, "cobblestone")) ?? "", /no block placed while standing on gravel at \(2, 60, 4\)/);
  assert.match(floatingPlaceRefusal(fakeBot(cells, { x: 2.5, y: 62.1, z: 4.5 }, "cobblestone", { onGround: false, vy: 0.02 })) ?? "", /no block placed/, "a jump's tower block");
  assert.equal(floatingPlaceRefusal(fakeBot(cells, { x: 2.5, y: 62.1, z: 4.5 }, "cobblestone", { onGround: false, vy: -0.7 })), null, "in a fall (the fall break, a clutch)");
  assert.equal(floatingPlaceRefusal(fakeBot(cells, { x: 2.5, y: 61, z: 4.5 }, "oak_boat")), null, "a boat is no block");
  assert.equal(floatingPlaceRefusal(fakeBot(cells, { x: -0.5, y: 61, z: 4.5 }, "cobblestone")), null, "on the rim");
  floatingFloorKnobs.noPlace = false;
  assert.equal(floatingPlaceRefusal(fakeBot(cells, { x: 2.5, y: 61, z: 4.5 }, "cobblestone")), null, "the line");
  floatingFloorKnobs.noPlace = true;
  const bot = fakeBot(cells, { x: 2.5, y: 61, z: 4.5 }, "cobblestone");
  assert.match(floatingDigRefusal(bot, new Vec3(5, 61, 4)) ?? "x", /^x$/, "the rim's stone over the band's level: nothing floating beside it");
  assert.match(floatingDigRefusal(bot, new Vec3(5, 60, 4)) ?? "", /no dig beside a floating block/);
  const controller = new AbortController();
  const inside = await liftFloatingRule(bot, async () => [floatingRuleLifted(bot), floatingPlaceRefusal(bot), floatingDigRefusal(bot, new Vec3(5, 60, 4))], controller.signal);
  assert.deepEqual(inside, [true, null, null], "lifted inside");
  assert.equal(floatingRuleLifted(bot), false, "and after");
  // A reaction cut with its await left behind: the lift ends at the abort.
  let release = (): void => undefined;
  const hung = liftFloatingRule(bot, () => new Promise<void>((resolve) => (release = resolve)), controller.signal);
  assert.equal(floatingRuleLifted(bot), true);
  controller.abort("cut");
  assert.equal(floatingRuleLifted(bot), false, "the abort ends the lift");
  release();
  await hung;
  assert.equal(floatingRuleLifted(bot), false);
});

test("23a: wayOffFloating: the nearest cell over a floor that holds, none from the band's middle when it is wider than the look", () => {
  const w = world(band());
  const way = wayOffFloating(w, { x: 1.5, y: 61, z: 4.5 });
  assert.ok(way);
  assert.deepEqual(way.cell, new Vec3(-1, 61, 4), "the west rim's top, two off");
  assert.equal(floatingAt(w, way.cell.offset(0, -1, 0)), false);
  const east = wayOffFloating(w, { x: 3.7, y: 61, z: 2.5 });
  assert.deepEqual(east?.cell, new Vec3(5, 61, 2), "the east rim, nearer from there");
  // A band 21 wide: nothing within the look of 6 from its middle.
  const wide: Record<string, string> = {};
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) wide[`${x},60,${z}`] = "gravel";
  assert.equal(wayOffFloating(world(wide), { x: 0.5, y: 61, z: 0.5 }), null);
});

test("23a: wayOffFloating away from the known hostiles (a flight's step off): never a cell nearer to one than the bot is", () => {
  const w = world(band());
  const here = { x: 1.5, y: 61, z: 4.5 };
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
  // A zombie to the west: the west rim, two off, lies toward it; the east rim instead.
  assert.deepEqual(wayOffFloating(w, here, new Set(), 6, [{ x: -5, y: 61, z: 4.5 }])?.cell, new Vec3(5, 61, 4));
  // One on each side: a cell of the west rim far enough along it, no nearer to either.
  const two = [{ x: -5, y: 61, z: 4.5 }, { x: 10, y: 61, z: 4.5 }];
  const way = wayOffFloating(w, here, new Set(), 6, two);
  assert.ok(way, "a way along the rim");
  for (const m of two) assert.ok(dist({ x: way.cell.x + 0.5, z: way.cell.z + 0.5 }, m) >= dist(here, m), `no nearer to ${m.x}`);
  // Round it on four sides: no step off at all (the flight then runs at once, the lesser harm).
  const four = [{ x: -3, y: 61, z: 4.5 }, { x: 6, y: 61, z: 4.5 }, { x: 1.5, y: 61, z: -1 }, { x: 1.5, y: 61, z: 10 }];
  assert.equal(wayOffFloating(w, here, new Set(), 6, four), null);
});
