// Round hog1 (docs/phases/hog1.md): the hold for a hoglin's blow stands back where no blow can come (hoglinGap.ts), on the run's
// place (fixtures/sites/hog1-tobycm5-55-pillar, read from tobycm5 run 55's recording at 175.0 min) and on made-up ground.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { blowCarriesOver } from "./fightEdge";
import { hoglinGapKnobs, HOGLIN_HALF, noBlowToCome, standForIt } from "./hoglinGap";
import { HOGLIN_REACH, inHoglinReach } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

type Block = { name: string; boundingBox: string };
const site = siteLookup(readSite("hog1-tobycm5-55-pillar")) as unknown as (p: Vec3) => Block | null;

/** The run's stand on the pillar's top and its hoglin on the ledge's end (the observations from 175.0 min on). */
const FEET = { x: -917.7, y: 51, z: 735.6 };
const HOGLIN = { x: -920.8, y: 51, z: 736, name: "hoglin" };

const AIR: Block = { name: "air", boundingBox: "empty" };
const STONE: Block = { name: "stone", boundingBox: "block" };
/** Made-up ground: the cells "x,y,z" of `blocks` are stone (or what the map names), the rest air. */
function ground(blocks: Record<string, Block | null>): (p: Vec3) => Block | null {
  return (p) => {
    const key = `${p.x},${p.y},${p.z}`;
    return key in blocks ? blocks[key] : AIR;
  };
}

test("hog1: the run's place: the pillar's top is one block, the ledge's end three cells of air off, the lava sea under the east", () => {
  for (let y = 46; y <= 50; y++) assert.equal(site(new Vec3(-918, y, 735))?.name, "netherrack", `the pillar at y ${y}`);
  for (const x of [-921, -920, -919]) for (const y of [49, 50, 51]) assert.equal(site(new Vec3(x, y, 736))?.boundingBox, "empty", `air at ${x}, ${y}, 736`);
  assert.equal(site(new Vec3(-922, 50, 736))?.boundingBox, "block", "the ledge's end");
  assert.equal(site(new Vec3(-915, 31, 735))?.name, "lava", "the lava sea east of the pillar");
});

test("hog1: there 13d's reading holds the sword (its blow from where it stands carries the bot over), and the hoglin is out of its reach", () => {
  assert.ok(blowCarriesOver(site, FEET, HOGLIN, 20), "the blow's push over a deadly edge");
  assert.ok(!inHoglinReach(HOGLIN, FEET), "3.1 off on x, its reach 1.83");
  // Where it stood its middle was 0.2 past its floor's edge: a stand a hoglin has.
  assert.ok(HOGLIN.x - -921 <= HOGLIN_HALF);
});

test("hog1: there no floor lets it strike: the hold stands back; with the knob off it holds as before", () => {
  assert.equal(standForIt(site, FEET, HOGLIN_REACH), null);
  assert.ok(noBlowToCome(site, FEET, HOGLIN, HOGLIN_REACH, inHoglinReach));
  // As it drifted in the run (3.2 off), and the bot in the air over the top (mc.pillar's jump, cut at once).
  assert.ok(noBlowToCome(site, FEET, { x: -920.9, y: 51, z: 736.2 }, HOGLIN_REACH, inHoglinReach));
  assert.ok(noBlowToCome(site, { ...FEET, y: 51.4 }, HOGLIN, HOGLIN_REACH, inHoglinReach));
  const was = hoglinGapKnobs.strike;
  hoglinGapKnobs.strike = false;
  try {
    assert.ok(!noBlowToCome(site, FEET, HOGLIN, HOGLIN_REACH, inHoglinReach), "the line");
  } finally {
    hoglinGapKnobs.strike = was;
  }
});

test("hog1: a block that bridges the gap toward it is a floor for it: held again", () => {
  // The model's last programs asked for a block at (-919, 50, 735), "extending the footing toward the hoglin".
  const bridged = (p: Vec3): Block | null => (p.x === -919 && p.y === 50 && p.z === 735 ? STONE : site(p));
  assert.deepEqual(standForIt(bridged, FEET, HOGLIN_REACH), { x: -919, y: 50, z: 735 });
  assert.ok(!noBlowToCome(bridged, FEET, HOGLIN, HOGLIN_REACH, inHoglinReach));
});

test("hog1: a hoglin in its reach is waited for whatever the floor", () => {
  const alone = ground({ "0,63,0": STONE });
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(standForIt(alone, feet, HOGLIN_REACH), null, "a lone block: no floor but its own");
  assert.ok(!noBlowToCome(alone, feet, { x: 1.9, y: 64, z: 0.5 }, HOGLIN_REACH, inHoglinReach), "1.4 off: it strikes");
  assert.ok(noBlowToCome(alone, feet, { x: 3.6, y: 64, z: 0.5 }, HOGLIN_REACH, inHoglinReach), "3.1 off across air: it does not");
});

test("hog1: a rim one wide (z11r-s2's, 13d's own case) keeps the hold: the hoglin stands on the bot's floor", () => {
  const rim: Record<string, Block> = {};
  for (let x = -6; x <= 0; x++) rim[`${x},63,0`] = STONE;
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.deepEqual(standForIt(ground(rim), feet, HOGLIN_REACH), { x: -3, y: 63, z: 0 });
  assert.ok(!noBlowToCome(ground(rim), feet, { x: -2.6, y: 64, z: 0.5 }, HOGLIN_REACH, inHoglinReach), "0.8 out of its reach after a blocked blow, floor to come on");
});

test("hog1: how far a floor counts: the block's edge within its reach and half its box, on x and on z, a level under to a level over", () => {
  const feet = { x: 0.5, y: 64, z: 0.5 };
  const far = HOGLIN_REACH + HOGLIN_HALF;
  assert.ok(far > 2.5 && far < 2.6);
  // East: a block [3, 4] begins 2.5 off (counts), [4, 5] 3.5 off (does not). West: [-3, -2] ends 2.5 off, [-4, -3] 3.5 off.
  assert.deepEqual(standForIt(ground({ "0,63,0": STONE, "3,63,0": STONE }), feet, HOGLIN_REACH), { x: 3, y: 63, z: 0 });
  assert.equal(standForIt(ground({ "0,63,0": STONE, "4,63,0": STONE }), feet, HOGLIN_REACH), null);
  assert.deepEqual(standForIt(ground({ "0,63,0": STONE, "-3,63,0": STONE }), feet, HOGLIN_REACH), { x: -3, y: 63, z: 0 });
  assert.equal(standForIt(ground({ "0,63,0": STONE, "-4,63,0": STONE }), feet, HOGLIN_REACH), null);
  // A diagonal counts on both axes.
  assert.deepEqual(standForIt(ground({ "0,63,0": STONE, "3,63,-3": STONE }), feet, HOGLIN_REACH), { x: 3, y: 63, z: -3 });
  // Levels: its feet one under the bot's (a floor two under them), at them, one over; not two under or two over.
  assert.deepEqual(standForIt(ground({ "0,63,0": STONE, "2,62,0": STONE }), feet, HOGLIN_REACH), { x: 2, y: 62, z: 0 });
  assert.deepEqual(standForIt(ground({ "0,63,0": STONE, "2,64,0": STONE }), feet, HOGLIN_REACH), { x: 2, y: 64, z: 0 });
  assert.equal(standForIt(ground({ "0,63,0": STONE, "2,61,0": STONE }), feet, HOGLIN_REACH), null);
  assert.equal(standForIt(ground({ "0,63,0": STONE, "2,65,0": STONE }), feet, HOGLIN_REACH), null);
});

test("hog1: the pillar under the bot is no floor for it, a wall beside is none, water is a way, an unloaded cell is not known", () => {
  const feet = { x: 0.5, y: 64, z: 0.5 };
  // The pillar's own blocks.
  assert.equal(standForIt(ground({ "0,63,0": STONE, "0,62,0": STONE, "0,61,0": STONE }), feet, HOGLIN_REACH), null);
  // A wall two off, three high: its top (y 65) is two over the feet's floor, out of the look; its lower blocks have a block over them.
  assert.equal(standForIt(ground({ "0,63,0": STONE, "2,62,0": STONE, "2,63,0": STONE, "2,64,0": STONE, "2,65,0": STONE }), feet, HOGLIN_REACH), null);
  assert.deepEqual(standForIt(ground({ "0,63,0": STONE, "2,63,1": { name: "water", boundingBox: "empty" } }), feet, HOGLIN_REACH), { x: 2, y: 63, z: 1 });
  assert.equal(standForIt(ground({ "0,63,0": STONE, "-2,62,2": null }), feet, HOGLIN_REACH), "unknown");
  assert.ok(!noBlowToCome(ground({ "0,63,0": STONE, "-2,62,2": null }), feet, { x: 3.6, y: 64, z: 0.5 }, HOGLIN_REACH, inHoglinReach), "not known: held");
});

test("hog1: on the rims 13d's hold was written at, the hoglin has floor to strike from: held as before", () => {
  const rims: Array<[string, Array<{ x: number; y: number; z: number }>]> = [
    // z11r-s2's rim (rimBack12t.itest.ts RIM_AT), z11a's corner (rimFence11p.itest.ts DEFEND_AT, CORNER_AT, FENCED_AT), z10s's ledge
    // and plateau (hoglinRim11d.itest.ts LEDGE_AT, PLATEAU).
    ["12t-z11r-s2-rim", [{ x: -385.5, y: 39, z: -695.5 }]],
    ["11p-z11a-rim", [{ x: 2069.7, y: 98, z: 94.4 }, { x: 2069.1, y: 97, z: 93.05 }, { x: 2069.6, y: 97, z: 93.45 }]],
    ["11d-z10s-ledge", [{ x: -1472.3, y: 54, z: -2258.5 }, { x: -1473.5, y: 55, z: -2256.5 }]]
  ];
  for (const [name, stands] of rims) {
    const lookup = siteLookup(readSite(name)) as unknown as (p: Vec3) => Block | null;
    for (const feet of stands) {
      const stand = standForIt(lookup, feet, HOGLIN_REACH);
      assert.ok(stand !== null && stand !== "unknown", `${name} at ${feet.x}, ${feet.y}, ${feet.z}: a floor for it (${JSON.stringify(stand)})`);
      // A hoglin a blocked blow's push out of its reach (3 off on x): still waited for.
      assert.ok(!noBlowToCome(lookup, feet, { x: feet.x + 3, y: feet.y, z: feet.z }, HOGLIN_REACH, inHoglinReach), `${name}: held`);
    }
  }
});
