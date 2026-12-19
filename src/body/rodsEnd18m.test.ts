// Round 18m (docs/phases/18m.md): z18f-s7 (the line b04da667, server 7) at 207.13 min: mc.blazeCage returned "farmed: rods, 6
// blazes killed, 7 rods carried" with the bot at (-1552.5, 63, 1904.3) inside its closed cage, health 10.5, food 20, no blaze in
// its half; one spawned in 1.7 off within 2 s and the chain to its death began. The pure half of the rods' end (rodsEndWay), and
// offline, on the place as the death left it (the fixture 18k-z18f-s7-spawner with the break-off's three blocks as air), the way
// out of that room that the leave takes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { emergencyDue, rodsEndKnobs, rodsEndWay } from "./blazeCage";
import { cageExits, interiorOf, kindOf, type CellKind, type V3 } from "./cagePlan";
import { readSite, siteLookup } from "./testing/siteFixture";

test("18m: the rods' end with no foe with the bot leaves at once (knob on), stays on the line; the walls first only when the emergency is due", () => {
  // z18f-s7: 10.5, no foe, the emergency not due (the fire's three 1s in the 5 s before: 12.3 to 9.3, then healed to 10.5).
  assert.equal(emergencyDue(10.5, 3), false, "z18f-s7's rods' end: not an emergency");
  assert.equal(rodsEndWay({ foes: 0, health: 10.5, due: false, leave: true, takeDown: false }), "out", "the fix: out at once");
  assert.equal(rodsEndWay({ foes: 0, health: 10.5, due: false, leave: false, takeDown: false }), "stay", "the line: the call returns in the cage");
  // Due by the emergency's rule (at 8 or under, or a fast fall): walled in where it can leave from, healed, out.
  assert.equal(emergencyDue(7.5, 0), true);
  assert.equal(rodsEndWay({ foes: 0, health: 7.5, due: true, leave: true, takeDown: false }), "walls");
  assert.equal(rodsEndWay({ foes: 0, health: 13, due: emergencyDue(13, 7), leave: true, takeDown: false }), "walls", "13 with 7 lost in 5 s: due");
  assert.equal(rodsEndWay({ foes: 0, health: 20, due: false, leave: true, takeDown: false }), "out");
  // A call that asked for the cage's takedown digs it down from inside as before.
  assert.equal(rodsEndWay({ foes: 0, health: 20, due: false, leave: true, takeDown: true }), "stay");
  assert.equal(rodsEndKnobs.leave, process.env.CAGE18M !== "off");
});

test("18m: with foes with the bot 9r's rule is unchanged (under 16 the walls, healed to full, then out; 16 or more out at once), knob on or off", () => {
  for (const leave of [true, false]) {
    assert.equal(rodsEndWay({ foes: 2, health: 10.5, due: false, leave, takeDown: false }), "walls");
    assert.equal(rodsEndWay({ foes: 1, health: 15.9, due: false, leave, takeDown: false }), "walls");
    assert.equal(rodsEndWay({ foes: 1, health: 16, due: false, leave, takeDown: false }), "out");
    assert.equal(rodsEndWay({ foes: 3, health: 20, due: false, leave, takeDown: true }), "out", "9r's leave came before the takedown as before");
  }
});

test("18m: z18f-s7's closed cage (the break-off's three blocks air again) has a way out on foot from the bot's half: the west wall's column, down 2", () => {
  const site = readSite("18k-z18f-s7-spawner");
  const look = siteLookup(site);
  const air = new Set(["-1553,63,1903", "-1553,64,1903", "-1553,65,1904"]);
  const kindAt = (p: V3): CellKind => {
    if (air.has(`${p.x},${p.y},${p.z}`)) return "open";
    const b = look(new Vec3(p.x, p.y, p.z)) as unknown as { name: string; boundingBox: string; shapes?: number[][] } | null;
    if (!b) return "unknown";
    const s = b.shapes;
    const full = b.boundingBox === "block" && Array.isArray(s) && s.length === 1 && s[0][0] === 0 && s[0][1] === 0 && s[0][2] === 0 && s[0][3] === 1 && s[0][4] === 1 && s[0][5] === 1;
    return kindOf({ name: b.name, full });
  };
  const room = interiorOf({ x: -1552, y: 63, z: 1902 }, 3);
  assert.deepEqual(room, { x0: -1554, x1: -1550, y0: 63, y1: 65, z0: 1900, z1: 1904 });
  const exits = cageExits(room, kindAt, { x: -1553, y: 63, z: 1904 });
  assert.ok(exits.length > 0, "a way out");
  const first = exits[0];
  assert.equal(first.inner.x, -1554, JSON.stringify(first));
  assert.equal(first.out.x, -1556, JSON.stringify(first));
  assert.equal(first.out.y, 61, `down 2: ${JSON.stringify(first)}`);
  assert.equal(first.digs, 2, "the wall's two blocks (the bot's own netherrack and cobblestone)");
});
