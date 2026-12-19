// Round 15m (docs/phases/15m.md): z15h-s10's death (line 20e3637f, server 10, 268.4 min, "slain by Zombie" at (14532, 40,
// 15315)). Offline, on the fixture of the place as the bot met it (testing/pocket15m.ts): the break-off's own reading of it
// (the pocket of 50 cells with no refuge 8 across, the pillar "3 up, out of their reach, the floor beside it 1 over its own"),
// and the decision of the stand in a shut-in break-off (kinStand.ts shutInStand).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { KIN_AT_HAND, kinKnobs, shutInStand } from "./kinStand";
import type { EntityInfo } from "./observe";
import { planPillar } from "./pillarUp";
import { FLIGHT_MIN_AWAY, pickRefuge } from "./reflexes";
import { BREAK_OFF_BLOCKS, POCKET15M, beforeTheBreakOff } from "./testing/pocket15m";
import { readSite, siteLookup } from "./testing/siteFixture";
import { landingOf, wayOutCells, type CellLookup } from "./walls";

const RUN = readSite(POCKET15M);
const BEFORE = beforeTheBreakOff(RUN);
const place = siteLookup(BEFORE);
const lookup: CellLookup = (x, y, z) => place(new Vec3(x, y, z));
const at = (x: number, y: number, z: number): string => place(new Vec3(x, y, z))?.name ?? "none";
/** The zombies where the break-off read them (1.2 off), and the bot's feet then (14529.7, 40, 15315.5). */
const ZOMBIES = [{ position: { x: 14529.5, z: 15316.6 } }, { position: { x: 14530.7, z: 15316.3 } }];
const FEET = { x: 14529, y: 40, z: 15315 };

test("15m: the place as the bot met it: the break-off's three blocks air, the arm_up's crafting table there, the shaft down into the cave", () => {
  for (const c of BREAK_OFF_BLOCKS) {
    assert.equal(siteLookup(RUN)(new Vec3(c.x, c.y, c.z))?.name, "cobblestone", `the run left one at ${c.x},${c.y},${c.z}`);
    assert.equal(at(c.x, c.y, c.z), "air", `none there when the break-off began: ${c.x},${c.y},${c.z}`);
  }
  assert.equal(at(14528, 40, 15316), "crafting_table");
  for (let y = 44; y <= 63; y++) assert.equal(at(14528, y, 15317), "air", `the bot's shaft at y ${y}`);
  for (const [x, z] of [[14529, 15315], [14530, 15315], [14529, 15316], [14530, 15316]]) assert.notEqual(at(x, 39, z), "air", `the pocket's floor under ${x},${z}`);
});

test("15m: the break-off's reading of the place, as the run's words: 50 cells reachable, none 8 across from here; the pillar 3 up, the floor beside it 1 over its own", () => {
  const cells = wayOutCells(lookup, landingOf(lookup, FEET));
  assert.equal(cells.length, 50);
  assert.ok(cells.enclosed);
  assert.equal(FLIGHT_MIN_AWAY, 8);
  assert.equal(pickRefuge(cells, { x: 14529.7, z: 15315.5 }, ZOMBIES), null, "no refuge: shut in");
  const pillar = planPillar(lookup, { x: 14529, y: 40, z: 15314 }, [{ name: "zombie", height: 1.95 }, { name: "zombie", height: 1.95 }], { carried: 38, digMs: () => 500 });
  assert.ok(pillar.ok);
  assert.equal(pillar.why, "3 up, out of their reach, the floor beside it 1 over its own");
  assert.equal(pillar.floor, 41);
});

const e = (name: string, distance: number, id = Math.floor(Math.random() * 1e6)): EntityInfo => ({ id, name, kind: "hostile", distance, position: { x: distance, y: 0, z: 0 } }) as unknown as EntityInfo;

test("15m shutInStand: in the stand kit with only the kin about, no climb under their blows: one at hand the stand now; none at hand the climb first, the stand where it did not get up; no way at all the stand; the back-off and closing walls as the line", () => {
  const now = 1_000_000;
  const run = [e("zombie", 1.2, 40393), e("zombie", 1.2, 40392)];
  const read = (over: Partial<Parameters<typeof shutInStand>[0]> = {}) =>
    shutInStand({ kit: true, hostiles: run, canHurt: () => true, shooter: (x) => x.name === "skeleton", now, way: "pillar", wallsClose: true, ...over });
  // The run: the pillar planned with the walls held by one of them (they close with one held, or not at all).
  assert.equal(read()?.stand, "now");
  assert.equal(read()?.target.id, 40393);
  assert.equal(read()?.kin, 2);
  assert.equal(read({ wallsClose: false })?.stand, "now");
  // None at hand yet (they come from 5 off): the climb is up before they come.
  const coming = [e("zombie", 5), e("zombie", 6)];
  assert.equal(read({ hostiles: coming, wallsClose: false })?.stand, "if_no_pillar", "no walls: the stand where the climb did not get up");
  assert.equal(read({ hostiles: coming, wallsClose: true }), null, "the walls close after it: the line's");
  assert.equal(read({ hostiles: [e("zombie", KIN_AT_HAND)], wallsClose: true })?.stand, "now", "at KIN_AT_HAND: at hand");
  assert.equal(read({ hostiles: [e("zombie", KIN_AT_HAND + 0.1)], wallsClose: true }), null);
  // No way out of their reach: no walls, the stand; walls that close with one held, the line's walls.
  assert.equal(read({ way: null, wallsClose: false })?.stand, "now");
  assert.equal(read({ way: null, hostiles: coming, wallsClose: false })?.stand, "now");
  assert.equal(read({ way: null, wallsClose: true }), null);
  // The one-wide passage's back-off (7h: 5 of 5): the line's.
  assert.equal(read({ way: "back" }), null);
  assert.equal(read({ way: "back", wallsClose: false }), null);
  // The stand's own limits (kinToStand): the kit, the kin only, no shooter in sight, at most two at hand.
  assert.equal(read({ kit: false }), null, "not the stand kit: the pillar as the line");
  assert.equal(read({ hostiles: [...run, e("skeleton", 9)] }), null, "a skeleton in sight");
  assert.equal(read({ hostiles: [e("wither_skeleton", 1.5)] }), null, "not the kin");
  assert.equal(read({ hostiles: [...run, e("zombie", 2)] }), null, "three at hand: the line's");
  assert.equal(read({ hostiles: [e("zombie", 9)], way: null, wallsClose: false }), null, "the nearest beyond 8");
  kinKnobs.shutIn = false;
  try {
    assert.equal(read(), null, "the switch off: the line");
    assert.equal(read({ way: null, wallsClose: false }), null);
  } finally {
    kinKnobs.shutIn = true;
  }
});
