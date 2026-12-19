// Round 12r (docs/phases/12r.md): z11j-s4's death (line 9777f97, server 4, 263 min, "slain by Zombie"). Offline, on the
// fixture of the place (testing/cave12r.ts) with the body's own physics (testing/jumpLab.ts) and the plugin's A*:
//   1. the flight's slide off the ledge's corner: the run's keys replayed at the rim (the line's guard lets the 13 down be at
//      17.5; the flight's worst fall held, lavaGuard.ts FLIGHT_WORST_FALL), and the plan round the corner (nav.ts
//      diagonalPastHoleCorner: in a flight no level diagonal past the wall's corner over the pit);
//   2. the stand after a failed flight (kinStand.ts): the kit, the kin, the failed flight, the rods' care.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { FLIGHT_WORST_FALL, fallHarms, fallKills, harmingFall, installLavaGuard, lethalFall } from "./lavaGuard";
import { diagonalPastHoleCorner, fallColumn, holdTheDriftAtEdges, keepOffLavaAndFire, keepStepsOnTheirLanding } from "./nav";
import { setReacting } from "./reacting";
import { CLOSE_AGAIN, FAILED_FLIGHT_MS, KIN_STAND_UP_TO, flightFailed, kinKnobs, kinToStand, rodsCareOff, standKit } from "./kinStand";
import type { EntityInfo } from "./observe";
import { BUCKET_SOURCE, CAVE12R, beforeTheFall, bucketWater } from "./testing/cave12r";
import { emulateWalk, keysOf, labBot } from "./testing/jumpLab";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Vec3[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
const RUN = readSite(CAVE12R);
const BEFORE = beforeTheFall(RUN);
const place = siteLookup(BEFORE);
const at = (x: number, y: number, z: number): string => place(V(x, y, z))?.name ?? "none";
const world = siteWorld(BEFORE, (_x, y) => (y < 20 ? "minecraft:stone" : "minecraft:air"));

// ---- the place ----------------------------------------------------------------------------------------------------------

test("12r: the run's place: the one-wide ledge at y 50 round the pit's north-east wall, the wall's corners, the pit 13 deep under it; the bucket's water the run left taken out", () => {
  // The ledge's cells (feet at 50) and the floors under them.
  for (const [x, z] of [[1342, -8746], [1343, -8745], [1344, -8744], [1344, -8743]]) {
    assert.equal(at(x, 50, z), "air", `the ledge's feet at ${x},${z}`);
    assert.notEqual(at(x, 49, z), "air", `its floor at ${x},${z}`);
  }
  // The wall's corners on the ledge's inner side, the pit's cells on its outer side, 13 deep to the floor at 36.
  assert.notEqual(at(1343, 50, -8746), "air", "the wall at the first corner");
  assert.notEqual(at(1344, 50, -8745), "air", "the wall at the second corner");
  for (const [x, z] of [[1342, -8745], [1343, -8744]]) {
    for (let y = 37; y <= 49; y++) assert.equal(at(x, y, z), "air", `the pit open at ${x},${y},${z}`);
    assert.notEqual(at(x, 36, z), "air", `the pit's floor under ${x},${z}`);
  }
  // The run's water (the fall reflex's bucket at the landing, run down the pit's floor to the west): 52 cells, none left.
  const water = bucketWater(RUN);
  assert.equal(water.size, 52);
  assert.ok(water.has(`${BUCKET_SOURCE.x},${BUCKET_SOURCE.y},${BUCKET_SOURCE.z}`));
  assert.equal(siteLookup(RUN)(V(1343, 37, -8744))?.name, "water", "in the fixture as the run left it");
  assert.equal(at(1343, 37, -8744), "air", "as the bot met it");
  assert.equal(at(1320, 35, -8810), "water", "the cave's own spring stays");
});

// ---- the slide off the corner (the guard) -------------------------------------------------------------------------------

/** The run's keys of its last ticks on the ledge (its fall record: forward and sprint, the drift's sneak, then none), from (1343.5, 50, -8744.4) at `v0`. */
const RUN_KEYS = ["fs", "fs", "fs", "c", "c", "fs", "c", ...Array(23).fill("-")];

function replayAtTheRim(v0: [number, number], reacting: string | null): { lowest: number; said: string[]; track: string[] } {
  const bot = labBot(world as never, V(1343.5, 50, -8744.4), 0, { health: 17.5 });
  bot.entity.velocity = V(v0[0], -0.0784, v0[1]);
  setReacting(bot, reacting);
  const g = installLavaGuard(bot, { hookEmit: false });
  const drift = holdTheDriftAtEdges(bot);
  const step = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  const said: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => said.push(w)) as never);
  let lowest = 99;
  const track: string[] = [];
  try {
    for (const k of RUN_KEYS) {
      bot.tick();
      const p = bot.entity.position;
      // The steering's keys for the next tick, the look at the plan's next node (1344.5, -8743.5), the guards after them.
      bot.entity.yaw = Math.atan2(-(1344.5 - p.x), -(-8743.5 - p.z));
      bot.setControlState("forward", k.includes("f"));
      bot.setControlState("sprint", k.includes("s"));
      step();
      drift();
      g.settle();
      lowest = Math.min(lowest, p.y);
      track.push(`${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${keysOf(bot)}`);
    }
  } finally {
    setReacting(bot, null);
  }
  return { lowest, said, track };
}

const SPEEDS: Array<[number, number]> = [
  [0.2, 0.1],
  [0.15, 0.12],
  [0.1, 0.15]
];

function withFlightFalls<T>(on: boolean, run: () => T): T {
  const before = process.env.LAVA_GUARD_FLIGHT_FALLS;
  process.env.LAVA_GUARD_FLIGHT_FALLS = on ? "on" : "off";
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.LAVA_GUARD_FLIGHT_FALLS;
    else process.env.LAVA_GUARD_FLIGHT_FALLS = before;
  }
}

test("12r: the run's last keys at the ledge's corner (the box held on x at 1343.7 by the wall, sliding south over the pit): the line's guard lets the fall of 13 be at 17.5 (2 of 3 speeds down); the flight's worst fall held, none down", () => {
  const line = withFlightFalls(false, () => SPEEDS.map((v) => replayAtTheRim(v, "flee")));
  const fellLine = line.filter((r) => r.lowest < 45).length;
  assert.ok(fellLine >= 2, `the line: ${fellLine} of 3 down\n${line.map((r) => r.track.slice(0, 10).join(" | ")).join("\n")}`);
  const fix = withFlightFalls(true, () => SPEEDS.map((v) => replayAtTheRim(v, "flee")));
  for (const r of fix) assert.ok(r.lowest >= 49.9, `held on the ledge: lowest ${r.lowest}\n${r.track.slice(0, 12).join(" | ")}`);
  // 17e (lavaGuard.ts FLIGHT_HURTING_FALL): in the low-health flight the limit said is 17e's (3) since, 12r's (6) with its knob off.
  assert.ok(fix.every((r) => r.said.some((w) => /would fall 13\.\d in a flight, more than it may \((6|3)\)/.test(w))), fix.map((r) => r.said.join(" ; ")).join("\n"));
});

test("12r: the flight's worst fall is the flights' only: the same keys under defend (a fight's steps) or no reaction fall as on the line", () => {
  for (const reacting of ["defend", null]) {
    const r = withFlightFalls(true, () => SPEEDS.map((v) => replayAtTheRim(v, reacting)));
    assert.ok(r.filter((x) => x.lowest < 45).length >= 2, `${reacting}: ${r.map((x) => x.lowest.toFixed(1)).join(", ")}`);
  }
});

test("12r: the fall rule with a worst fall: a fall of 7 or more onto ground harms (4 health), 6 does not; one that kills as before; the gate's depth the shallower", () => {
  const rule = { health: 17.5, reduction: 0, minY: -64, fallen: 0 };
  const flight = { ...rule, worstFall: FLIGHT_WORST_FALL };
  assert.equal(fallKills(rule, 13, "stone"), false, "13 at 17.5 kills not");
  assert.equal(fallHarms(rule, 13, "stone"), false, "the line's rule: no harm");
  assert.equal(fallHarms(flight, 13, "stone"), true, "a flight's: 10 is more than it may");
  assert.equal(fallHarms(flight, 7, "stone"), true, "7: 4");
  assert.equal(fallHarms(flight, 6, "stone"), false, "6: 3");
  assert.equal(fallHarms(flight, 13, "hay_block"), false, "hay takes 80% off: 2");
  assert.equal(fallHarms(flight, 25, "stone"), true, "one that kills");
  assert.equal(harmingFall(rule), lethalFall(rule));
  assert.equal(harmingFall(flight), 7);
  assert.equal(harmingFall({ ...flight, fallen: 2 }), 5, "a fall under way counts");
});

// ---- the plan round the corner ------------------------------------------------------------------------------------------

function plannerBot(from: Vec3): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    health: 17.5,
    entity: { id: 1, position: from.clone(), velocity: V(0, 0, 0), effects: {}, onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62 },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    world,
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The flight's moves (flightMovements: no digging, no towers, sprinting) with the body's rules (keepOffLavaAndFire's). */
function flightMoves(bot: Bot): Movements {
  const m = new Movements(bot);
  m.canDig = false;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, m);
  return m;
}

const cornerDiagonals = (path: Vec3[]): string[] => {
  const out: string[] = [];
  const lookup = (p: Vec3) => world.getBlock(p) as never;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (Math.abs(b.x - a.x) !== 1 || Math.abs(b.z - a.z) !== 1 || b.y > a.y) continue;
    const blockedAt = (dx: number, dy: number, dz: number): boolean => (world.getBlock(V(a.x + dx, a.y + dy, a.z + dz)) as { boundingBox?: string } | null)?.boundingBox === "block";
    if (diagonalPastHoleCorner(lookup, blockedAt, a, { x: b.x - a.x, z: b.z - a.z })) out.push(`${a.x},${a.y},${a.z}>${b.x},${b.y},${b.z}`);
  }
  return out;
};

test("12r: the run's way down to the ledge's end (from where the flight began, (1341, 56, -8755)): calm, the plugin's plan takes both corners' diagonals over the pit; in a flight it goes round them (a step up and down), the box on floors", () => {
  const bot = plannerBot(V(1341.5, 56, -8754.5));
  const m = flightMoves(bot);
  const planOf = (): { status: string; path: Vec3[] } => new AStar(new Move(1341, 56, -8755, 0, 0), m, new goals.GoalBlock(1344, 50, -8743), 4000, 4000).compute();
  const calm = planOf();
  assert.equal(calm.status, "success");
  assert.deepEqual(cornerDiagonals(calm.path), ["1342,50,-8746>1343,50,-8745", "1343,50,-8745>1344,50,-8744"]);
  setReacting(bot, "flee");
  try {
    const flight = planOf();
    assert.equal(flight.status, "success");
    assert.deepEqual(cornerDiagonals(flight.path), [], flight.path.map((p) => `${p.x},${p.y},${p.z}`).join(" "));
    // Walked with the body's physics and the plugin's keys, the guards on: on the ledge to its end, never down.
    const nodes = flight.path.slice(flight.path.findIndex((p) => p.y <= 51)).map((p) => V(p.x + 0.5, p.y, p.z + 0.5));
    const walker = labBot(world as never, nodes[0].clone(), 0, { health: 17.5 });
    setReacting(walker, "flee");
    const walked = emulateWalk(walker, nodes.slice(1), 120, { guard: true });
    setReacting(walker, null);
    assert.ok(walked.lowest >= 49.9 && walked.left === 0, `walked: lowest ${walked.lowest}, left ${walked.left}\n${walked.track.slice(0, 40).join(" | ")}`);
  } finally {
    setReacting(bot, null);
  }
});

test("12r diagonalPastHoleCorner: a blocked side and a hole of 7 or more on the other (or to lava); not with both sides open, nor a shallow hole, nor water under it", () => {
  const lookup = (p: Vec3) => world.getBlock(p) as never;
  const blockedOf = (n: { x: number; y: number; z: number }) => (dx: number, dy: number, dz: number): boolean => (world.getBlock(V(n.x + dx, n.y + dy, n.z + dz)) as { boundingBox?: string } | null)?.boundingBox === "block";
  const corner = { x: 1343, y: 50, z: -8745 };
  assert.ok(diagonalPastHoleCorner(lookup, blockedOf(corner), corner, { x: 1, z: 1 }), "the run's second corner");
  assert.ok(diagonalPastHoleCorner(lookup, blockedOf({ x: 1342, y: 50, z: -8746 }), { x: 1342, y: 50, z: -8746 }, { x: 1, z: 1 }), "its first");
  assert.ok(!diagonalPastHoleCorner(lookup, () => false, corner, { x: 1, z: 1 }), "both sides open: no corner to catch");
  // A made-up column: a floor 6 down is no hole for it, 7 is; water at its foot ends a fall unhurt.
  const column = (floorAt: number, foot = "stone") => (p: Vec3) => ({ name: p.y === floorAt ? foot : p.y < floorAt ? "stone" : "air", boundingBox: p.y <= floorAt && foot !== "water" ? "block" : p.y < floorAt ? "block" : "empty" });
  assert.ok(!fallColumn(column(43), 0, 49, 0, FLIGHT_WORST_FALL), "a floor 6 under the feet's level: a fall of 6");
  assert.ok(fallColumn(column(42), 0, 49, 0, FLIGHT_WORST_FALL), "7");
  assert.ok(!fallColumn(column(30, "water"), 0, 49, 0, FLIGHT_WORST_FALL), "into water");
});

// ---- the stand (kinStand.ts) --------------------------------------------------------------------------------------------

const e = (name: string, distance: number, id = Math.floor(Math.random() * 1e6)): EntityInfo => ({ id, name, kind: "hostile", distance, position: { x: distance, y: 0, z: 0 } }) as unknown as EntityInfo;

test("12r standKit: the run's kit (full iron, a shield, a stone sword) stands; a wooden or golden sword, less than full iron, or no shield does not", () => {
  assert.ok(standKit({ weapon: "stone_sword", armour: 15, shield: true }));
  assert.ok(standKit({ weapon: "diamond_sword", armour: 20, shield: true }));
  assert.ok(!standKit({ weapon: "wooden_sword", armour: 15, shield: true }));
  assert.ok(!standKit({ weapon: "golden_sword", armour: 15, shield: true }));
  assert.ok(!standKit({ weapon: "stone_sword", armour: 13, shield: true }), "a piece worn out or a golden helmet short");
  assert.ok(!standKit({ weapon: "stone_sword", armour: 15, shield: false }));
  assert.ok(!standKit({ weapon: null, armour: 20, shield: true }));
});

test("12r flightFailed: a blow of the kin in it, or one of them within 5 at its end (\"a hostile came close again\")", () => {
  assert.ok(flightFailed({ kinBlows: 1, closestKin: null }));
  assert.ok(flightFailed({ kinBlows: 0, closestKin: CLOSE_AGAIN }));
  assert.ok(!flightFailed({ kinBlows: 0, closestKin: 5.5 }));
  assert.ok(!flightFailed({ kinBlows: 0, closestKin: null }), "shaken off");
});

test("12r kinToStand: z11j-s4's cave after the first flight (health 9, the zombie 4 off, the zombie villager 9, creepers 10 and 16, a spider 11 on the ledge): the zombie stood against; not before a failed flight, nor 20 s after it, nor with a shooter in sight, more than three of the kin, another kind near, or less gear", () => {
  const now = 100_000;
  const cave = [e("zombie", 4, 1), e("zombie_villager", 9.2, 2), e("creeper", 10.5, 3), e("spider", 11, 4), e("creeper", 16, 5)];
  const read = (o: Partial<Parameters<typeof kinToStand>[0]> = {}) => kinToStand({ kit: true, hostiles: cave, canHurt: () => true, shooter: (x) => x.name === "skeleton", failedAt: now - 5000, now, ...o });
  assert.deepEqual(read()?.target.id, 1);
  assert.equal(read()?.kin, 2, "the zombie and the villager within 10 (the creeper is none of it)");
  assert.equal(read({ failedAt: null }), null, "the flight first");
  assert.equal(read({ failedAt: now - FAILED_FLIGHT_MS - 1 }), null, "too long ago");
  assert.equal(read({ kit: false }), null);
  assert.equal(read({ hostiles: [...cave, e("skeleton", 14, 9)] }), null, "a skeleton in sight within 16");
  assert.equal(read({ hostiles: [e("zombie", 2, 1), e("witch", 7, 6)] }), null, "a witch near: its own rules");
  const many = Array.from({ length: KIN_STAND_UP_TO + 1 }, (_, i) => e("zombie", 2 + i, 10 + i));
  assert.equal(read({ hostiles: many }), null, "four of the kin: the crowd's and the flight's");
  assert.equal(read({ hostiles: many.slice(0, KIN_STAND_UP_TO) })?.kin, KIN_STAND_UP_TO);
  assert.equal(read({ hostiles: [e("zombie", 9, 1)] }), null, "the nearest beyond 8: not yet");
  assert.equal(read({ hostiles: [e("zombie", 1, 1), e("zombie", 2, 2), e("zombie_villager", 2.5, 3)] }), null, "three at hand at once: the flight (the measure)");
  assert.equal(read({ hostiles: [e("zombie", 1, 1), e("zombie", 2, 2), e("zombie_villager", 6, 3)] })?.kin, 3, "two at hand, the third coming");
  assert.equal(read({ hostiles: [e("spider", 3, 7)] })?.target.id, 7, "a spider");
  assert.equal(read({ hostiles: [e("drowned", 3, 8)] }), null, "never a drowned (the owner's word: run from it)");
  kinKnobs.stand = false;
  try {
    assert.equal(read(), null, "the switch off");
  } finally {
    kinKnobs.stand = true;
  }
});

test("12r rodsCareOff: the rods' 4 left out of the flight's health in the stand kit with only the kin near; kept with a blaze, a wither skeleton or a skeleton near, or less gear", () => {
  assert.ok(rodsCareOff(true, [e("zombie", 4)]));
  assert.ok(rodsCareOff(true, [e("zombie", 4), e("zombie_villager", 6)]));
  assert.ok(!rodsCareOff(true, []), "none near: as the line");
  assert.ok(!rodsCareOff(true, [e("zombie", 4), e("blaze", 6)]));
  assert.ok(!rodsCareOff(true, [e("wither_skeleton", 3)]));
  assert.ok(!rodsCareOff(true, [e("zombie", 3), e("skeleton", 7)]));
  assert.ok(!rodsCareOff(false, [e("zombie", 4)]));
  kinKnobs.rodsKin = false;
  try {
    assert.ok(!rodsCareOff(true, [e("zombie", 4)]), "the switch off");
  } finally {
    kinKnobs.rodsKin = true;
  }
});
