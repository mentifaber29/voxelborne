// Round 7y: the bare first night (respawnNight.ts judgeDigIn, bareHole, nightOf). z1y-s1 (4e533de, 15.7 min): the run's
// start with nothing in the badlands, no tree in sight; at night on the desert's coast 25 flights from spiders, husks and
// zombies until four caught it. 6t's hole held only within two minutes of a respawn. The server side: bareNight7y.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BARE_NEAR, HOLE_FAR, HOLE_NEAR, MAX_DIG_INS, NIGHT_SHELTERS, bareHole, freshRespawn, judgeDigIn, nightOf, RESPAWN_NIGHT_MS, type DigInState } from "./respawnNight";

/** The run's start: no respawn noted, nothing carried, night at the surface. */
const start: DigInState = { sinceRespawnMs: null, night: true, armour: "none", armed: false, makings: false, sealed: false, digIns: 0, tonight: 0, hostiles: [] };
const mob = (name: string, distance: number, inSight = true) => ({ name, distance, inSight });

test("7y: bare at night with no respawn, any mob that walks within 16 leads into a hole until the day", () => {
  assert.equal(judgeDigIn(start), null, "nothing about");
  // z1y-s1's: a spider 9.7 off, a husk 10, a zombie 9.9 (each a flight on the line).
  for (const m of [mob("spider", 9.7), mob("husk", 10), mob("zombie", 9.9), mob("zombie_villager", 12), mob("parched", 14, false), mob("skeleton", 15, false), mob("witch", 13)]) {
    const why = judgeDigIn({ ...start, hostiles: [m] });
    assert.match(why ?? "", /^at night at the surface with nothing \(no weapon, no armour, nothing for a sword\), /, m.name);
    assert.match(why ?? "", /into a hole, or up a pillar out of their reach, until the day$/, m.name);
  }
  assert.match(judgeDigIn({ ...start, hostiles: [mob("husk", 12)] }) ?? "", /husk 12 blocks away \(a flight from one at night with nothing only meets the next\)/);
  assert.match(judgeDigIn({ ...start, hostiles: [mob("parched", 12)] }) ?? "", /parched 12 blocks away in sight \(it shoots the bot as it runs\)/, "the desert's skeleton is a shooter");
  assert.equal(judgeDigIn({ ...start, hostiles: [mob("zombie", BARE_NEAR + 0.5)] }), null, "beyond 16");
});

test("7y: the leads hold (the flight first), and what is not a cue: a creeper, a drowned, what flies", () => {
  assert.equal(judgeDigIn({ ...start, hostiles: [mob("husk", 8.7)] }), null, "a narrow one within 9 follows down an open hole: the flight first");
  assert.equal(judgeDigIn({ ...start, hostiles: [mob("spider", 5.9)] }), null, "a spider within 6 bites through the digs");
  assert.equal(judgeDigIn({ ...start, hostiles: [mob("zombie", 12), mob("zombie", 4)] }), null, "one at hand: the flight, whoever else is about");
  assert.ok(judgeDigIn({ ...start, hostiles: [mob("spider", 6.1)] }), "a spider 6 behind after a flight");
  assert.ok(judgeDigIn({ ...start, hostiles: [mob("zombie", 9.1)] }), "a zombie 9 behind");
  for (const name of ["creeper", "drowned", "phantom", "bat"]) assert.equal(judgeDigIn({ ...start, hostiles: [mob(name, 12)] }), null, name);
  assert.ok(judgeDigIn({ ...start, hostiles: [mob("creeper", 12), mob("husk", 11)] }), "a husk beside a creeper still leads to it");
});

test("7y: only with nothing to fight with, at night at the surface, a few times a night at most", () => {
  const husk = { hostiles: [mob("husk", 11)] };
  assert.ok(judgeDigIn({ ...start, ...husk }));
  assert.equal(judgeDigIn({ ...start, ...husk, night: false }), null, "by day (or below ground)");
  assert.equal(judgeDigIn({ ...start, ...husk, armed: true }), null, "a weapon: the fight");
  assert.equal(judgeDigIn({ ...start, ...husk, armour: "part" }), null, "armour worn: the night's care");
  assert.equal(judgeDigIn({ ...start, ...husk, makings: true }), null, "a sword's makings: the sword first (arm_up)");
  assert.equal(judgeDigIn({ ...start, ...husk, sealed: true }), null, "sealed in already");
  assert.ok(judgeDigIn({ ...start, ...husk, tonight: NIGHT_SHELTERS - 1 }));
  assert.equal(judgeDigIn({ ...start, ...husk, tonight: NIGHT_SHELTERS }), null, "the night's shelters used up");
  // 6t's respawn keeps its own count and its words; the night's count is not its.
  const fresh = { ...start, ...husk, sinceRespawnMs: 30_000 };
  assert.match(judgeDigIn(fresh) ?? "", /^respawned 30 s ago at night with nothing, husk 11 blocks away .*: into a hole for the moment$/);
  assert.ok(judgeDigIn({ ...fresh, tonight: NIGHT_SHELTERS }), "6t's count is the respawn's");
  assert.equal(judgeDigIn({ ...fresh, digIns: MAX_DIG_INS }), null);
  assert.equal(freshRespawn(null), false);
  assert.equal(freshRespawn(RESPAWN_NIGHT_MS), true);
  assert.equal(freshRespawn(RESPAWN_NIGHT_MS + 1), false);
});

test("7y: the night a game time belongs to, dusk to dusk", () => {
  assert.equal(nightOf(14000), 0);
  assert.equal(nightOf(23999), 0);
  assert.equal(nightOf(24500), 0, "the morning's last half minute is the same night");
  assert.equal(nightOf(30000), 0, "the day after it too: no shelter by day");
  assert.equal(nightOf(36000), 1, "the next dusk");
  assert.equal(nightOf(6000), -1);
});

type Cells = Record<string, string>;
/** A world of named cells; everything else stone below y 64 and air from it. */
function world(cells: Cells, ground = 64): (p: { x: number; y: number; z: number }) => { name: string; boundingBox: string } {
  return (p) => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < ground ? "stone" : "air");
    return { name, boundingBox: name === "air" || name === "water" || name === "dead_bush" ? "empty" : "block" };
  };
}
/** The ground 63 down to 64 - depth of `top` then `under`, over x and z within `r` of (cx, cz). */
function ground(cells: Cells, top: string, under: string, depth: number, r = 12, cx = 0, cz = 0): Cells {
  for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) for (let k = 1; k <= depth; k++) cells[`${x},${64 - k},${z}`] = k === 1 ? top : under;
  return cells;
}
const feet = { x: 0, y: 64, z: 0 };

test("7y: the hole has a roof: the dirt its own digs give, or a block carried that does not fall; never sand", () => {
  // Grass on dirt: the digs give dirt, the roof.
  assert.deepEqual(bareHole(world(ground({}, "grass_block", "dirt", 4)), feet, { roofCarried: null, mobs: [] }), { spot: feet, roof: "dirt", far: false });
  // The desert: sand four deep, nothing carried that does not fall (z1y-s1 carried 3 red sand and 2 sand): no hole.
  const desert = world(ground({}, "sand", "sand", 4));
  assert.equal(bareHole(desert, feet, { roofCarried: null, mobs: [] }), null, "sand roofs nothing: it falls");
  // The same with a dirt carried: the hole.
  assert.deepEqual(bareHole(desert, feet, { roofCarried: "dirt", mobs: [] }), { spot: feet, roof: "dirt", far: false });
  // Terracotta (the badlands): the hand digs none.
  assert.equal(bareHole(world(ground({}, "terracotta", "terracotta", 6)), feet, { roofCarried: "dirt", mobs: [] }), null);
  // Sand over dirt: the third dig gives dirt.
  assert.equal(bareHole(world(ground({}, "sand", "dirt", 4)), feet, { roofCarried: null, mobs: [] })?.roof, "dirt");
});

test("7y: no hole near, one further off with a roof, on the side away from every mob", () => {
  // Terracotta round the bot, grass on dirt 7 to 9 east and 7 to 9 west.
  const cells = ground({}, "terracotta", "terracotta", 6);
  ground(cells, "grass_block", "dirt", 4, 1, 8, 0);
  ground(cells, "grass_block", "dirt", 4, 1, -8, 0);
  const lookup = world(cells);
  const none = bareHole(lookup, feet, { roofCarried: null, mobs: [] });
  assert.ok(none && none.far && Math.abs(none.spot.x) >= 7 && Math.abs(none.spot.x) <= 9, JSON.stringify(none));
  // A husk 14 off to the east: the west patch, away from it.
  const west = bareHole(lookup, feet, { roofCarried: null, mobs: [{ name: "husk", position: { x: 14.5, y: 64, z: 0.5 } }] });
  assert.ok(west && west.spot.x < 0, JSON.stringify(west));
  // Husks both ways: no walk toward either.
  assert.equal(bareHole(lookup, feet, { roofCarried: null, mobs: [{ name: "husk", position: { x: 14.5, y: 64, z: 0.5 } }, { name: "husk", position: { x: -14.5, y: 64, z: 0.5 } }] }), null);
  // Further than HOLE_FAR: not looked for.
  const far = ground(ground({}, "terracotta", "terracotta", 6, 14), "grass_block", "dirt", 4, 1, HOLE_FAR + 2, 0);
  assert.equal(bareHole(world(far), feet, { roofCarried: null, mobs: [] }), null);
  // A spot within HOLE_NEAR is taken whatever the mobs (the reflex's leads decide when).
  const near = ground(ground({}, "terracotta", "terracotta", 6), "grass_block", "dirt", 4, 0, HOLE_NEAR, 0);
  assert.deepEqual(bareHole(world(near), feet, { roofCarried: null, mobs: [{ name: "zombie", position: { x: 12.5, y: 64, z: 0.5 } }] })?.far, false);
});

test("7y: the bare night's pillar puts the feet 3 over their floor where 3 blocks are carried, else 2 as 7h's", async () => {
  const { planPillar } = await import("./pillarUp");
  // A flat floor: solid below y 64, open from it.
  const lookup = (x: number, y: number, z: number) => ({ name: y < 64 ? "terracotta" : "air", boundingBox: y < 64 ? "block" : "empty" });
  const digMs = () => 0;
  const zombies = [{ name: "zombie", height: 1.95 }, { name: "husk", height: 1.95 }];
  const three = planPillar(lookup, feet, zombies, { carried: 5, over: 3, digMs });
  assert.equal(three.ok, true);
  assert.equal(three.blocks, 3);
  assert.equal(three.top, 67);
  assert.match(planPillar(lookup, feet, zombies, { carried: 2, over: 3, digMs }).why, /2 blocks carried, 3 wanted/);
  assert.equal(planPillar(lookup, feet, zombies, { carried: 2, digMs }).blocks, 2, "7h's 2 by default");
});
