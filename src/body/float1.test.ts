// Round float1 (docs/phases/float1.md; tobycm1 run 10-r2): on a floating floor a build is cut off and the body gets off it as a
// player would (floatingWayOut.ts), and the refusal says so (floatingFloor.ts floatingPlaceRefusal). The owner's words: "standing on a floating gravel block he must not build, that is
// right. But then he has to take a step aside, or get away from there ... only standing there and then giving up makes no sense."
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { buildAskedAt, float1Knobs, floatingAt, floatingPlaceRefusal, noteWayOff } from "./floatingFloor";
import { pearlWayRefusal, plannerCells } from "./floatingWayOut";
import { aimPearl, PEARL_REACH, QUICK_REACH } from "./lavaPearl";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const EMPTY = /air|lava|water|fire|grass|fern|vine|snow$/;
const block = (name: string): Info => ({ name, boundingBox: EMPTY.test(name) ? "empty" : "block" });
/** A world of `cells` ("x,y,z" -> name) over air; stone at y 50 and under. */
const world = (cells: Record<string, string>) => (p: Vec3): Info => block(cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= 50 ? "stone" : "air"));

/** One gravel block at (0, 60, 0) over lava, lava round it at 60; a stone ledge at x 3 to 5 (top 60), a stone wall at z -3. */
function islet(): Record<string, string> {
  const cells: Record<string, string> = {};
  for (let x = -2; x <= 5; x++) {
    for (let z = -2; z <= 2; z++) {
      for (let y = 51; y <= 59; y++) cells[`${x},${y},${z}`] = "lava";
      cells[`${x},60,${z}`] = x >= 3 ? "stone" : "lava";
    }
    for (let y = 51; y <= 64; y++) cells[`${x},${y},-3`] = "stone";
  }
  cells["0,60,0"] = "gravel";
  return cells;
}

afterEach(() => {
  float1Knobs.ways = true;
  float1Knobs.cut = true;
});

test("float1: plannerCells: floors that hold near the islet, nearest first, none on the gravel, in lava or under a lava head", () => {
  const cells = islet();
  const w = world(cells);
  const out = plannerCells(w as never, new Vec3(0.5, 61, 0.5)).map((c) => `${c.x},${c.y},${c.z}`);
  assert.ok(out.length > 0);
  assert.ok(out.includes("3,61,0"), "the ledge's nearest top");
  assert.ok(out.includes("0,61,-3"), "a cell inside the wall: a dig into it");
  assert.ok(out.indexOf("3,61,0") < out.indexOf("4,61,0") && out.indexOf("3,61,0") < 4, "nearest first");
  for (const c of out) {
    const [x, y, z] = c.split(",").map(Number);
    const below = cells[`${x},${y - 1},${z}`] ?? (y - 1 <= 50 ? "stone" : "air");
    assert.equal(below, "stone", `${c} stands on stone`);
    assert.notEqual(cells[`${x},${y},${z}`], "lava", `${c}: feet out of lava`);
  }
  assert.ok(!out.includes("0,61,0"), "not the gravel itself");
  // A floating floor elsewhere is no landing.
  const gravelLedge = { ...cells, "3,60,0": "gravel", "3,59,0": "air" };
  assert.ok(!plannerCells(world(gravelLedge) as never, new Vec3(0.5, 61, 0.5)).some((c) => c.x === 3 && c.z === 0 && c.y === 61));
});

test("float1: pearlWayRefusal: no pearl, low health, the End run's 14 kept unless the floor lies over lava or a deadly fall", () => {
  assert.match(pearlWayRefusal({ pearls: 0, health: 20, floorRefusal: null, danger: null }) ?? "", /no ender pearl/);
  assert.match(pearlWayRefusal({ pearls: 14, health: 6, floorRefusal: null, danger: "lava" }) ?? "", /health 6/);
  assert.equal(pearlWayRefusal({ pearls: 14, health: 7, floorRefusal: null, danger: "lava" }), null);
  assert.match(pearlWayRefusal({ pearls: 14, health: 20, floorRefusal: "keeps 14", danger: null }) ?? "", /the 14 an End run keeps/);
  assert.equal(pearlWayRefusal({ pearls: 14, health: 20, floorRefusal: "keeps 14", danger: "a floor of gravel over lava" }), null, "mortal danger (10o2)");
  assert.equal(pearlWayRefusal({ pearls: 16, health: 20, floorRefusal: null, danger: null }), null);
});

test("float1: aimPearl's accept: from the run's gravel, the throw lands on a floor that holds, not on the next gravel", () => {
  const fx = readSite("float1-10r2");
  const base = siteLookup(fx);
  // The shaft the walk dug down to the gravel (recording 379 to 386 s), air as in the run.
  const dug = new Set(["-82,35,-158", "-82,36,-158", "-82,37,-158", "-82,38,-158", "-82,39,-158", "-82,40,-158", "-82,41,-158", "-81,41,-158", "-82,42,-158", "-81,42,-158", "-81,43,-158"]);
  const air = base(new Vec3(-82, 33, -159))!;
  const lookup = (p: Vec3) => (dug.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ? air : base(p));
  const feet = new Vec3(-81.52, 32, -158.42);
  const eyes = { x: feet.x, y: feet.y + 1.62, z: feet.z };
  const floats = (cell: Vec3) => floatingAt(lookup as never, cell.offset(0, -1, 0));
  const old = aimPearl(lookup as never, eyes, { x: 0, y: 0, z: 0 }, QUICK_REACH);
  assert.ok(old && floats(old.cell), "the line: the nearest landing is the other floating gravel at (-81, 31, -161)");
  for (const reach of [QUICK_REACH, PEARL_REACH]) {
    const aim = aimPearl(lookup as never, eyes, { x: 0, y: 0, z: 0 }, reach, (c) => !floats(c));
    assert.ok(aim, `an aim within ${reach}`);
    assert.equal(floats(aim.cell), false, "lands on a floor that holds");
    assert.ok(aim.holds, "an aim whose landing holds");
  }
});

/** A bot as the refusal reads it, on the islet's gravel. */
function onGravel(): Bot {
  const w = world(islet());
  return {
    entity: { position: new Vec3(0.5, 61, 0.5), onGround: true, velocity: new Vec3(0, 0, 0) },
    blockAt: (p: Vec3) => w(p),
    heldItem: { name: "netherrack" },
    registry: { blocksByName: { netherrack: {} } }
  } as unknown as Bot;
}

test("float1: the refusal cuts the build off, asks the body off at once, and says what the way off found", () => {
  const bot = onGravel();
  float1Knobs.cut = false;
  assert.match(floatingPlaceRefusal(bot) ?? "", /^no block placed while standing on gravel at \(0, 60, 0\)[^:]*: step off it onto a floor that holds first$/, "the line: 23a's words");
  assert.equal(buildAskedAt(bot), null, "the line asks nothing of the body");
  float1Knobs.cut = true;
  const before = Date.now();
  assert.match(floatingPlaceRefusal(bot) ?? "", /no block placed while standing on gravel at \(0, 60, 0\).*: the build is cut off and the body gets off it now .*ender pearl.*place from a floor that holds/);
  const asked = buildAskedAt(bot, true);
  assert.ok(asked !== null && asked >= before, "the ask for the body");
  assert.equal(buildAskedAt(bot), null, "cleared");
  noteWayOff(bot, { off: false, text: "still on the floating floor, no way off found: no pearl" }, new Vec3(3, 60, 0));
  assert.match(floatingPlaceRefusal(bot) ?? "", /the build is cut off and the body gets off it now/, "a note of another floor says nothing here");
  noteWayOff(bot, { off: false, text: "still on the floating floor, no way off found: no pearl" }, new Vec3(0, 60, 0));
  assert.match(floatingPlaceRefusal(bot) ?? "", /the body found no way off it 0 s ago \(still on the floating floor, no way off found: no pearl\) and tries again shortly/);
  noteWayOff(bot, { off: true, text: "off the gravel" }, new Vec3(0, 60, 0));
  assert.match(floatingPlaceRefusal(bot) ?? "", /the build is cut off and the body gets off it now/, "a way off that got off says nothing of it");
});
