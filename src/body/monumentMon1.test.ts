// mon1 (docs/phases/mon1.md): the round's pure decisions, on the tests' world's monument as the server showed it
// (monumentFactsMon1.itest.ts: its blocks' chunks x 3904..3968, z 11424..11488, sections from y 32; its three elders).
// The end moved out of the zone, the zone from the elders' 50, the depth out of their reach under it, the way down outside it
// for a start's column in it, the boat's way round it, the Mining Fatigue's line and the refusal of a dig under it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import { boatRoute, legByZone } from "./boatWater";
import { GoalDownTo } from "./swim";
import { fatigueLine, fatigueOf, fatigueRefusal, timeWords, watchFatigue } from "./miningFatigue";
import { acrossOutOfReach, DIVE_SLACK, diveSpot, ELDER_REACH, ELDER_WANDER, inside, monumentZone, outToEdge, reachTop, tunnelTop, zoneNear, type MonumentSeen } from "./monument";
import { belowPlan, outsidePlan } from "./strongholdSearch";

const ELDERS = [
  { x: 3919.6, y: 44, z: 11469.6 },
  { x: 3935.8, y: 52, z: 11458.9 },
  { x: 3949, y: 42, z: 11464 }
];
const BLOCKS = { minX: 3904, maxX: 3968, minZ: 11424, maxZ: 11488, minY: 32, maxY: 64 };
const SEEN: MonumentSeen = { blocks: BLOCKS, guardians: [...ELDERS], elders: [...ELDERS] };
const MIDDLE = { x: 3936.5, z: 11456.5 };

const far = (p: { x: number; y: number; z: number }): number => Math.min(...ELDERS.map((e) => Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z)));

test("the zone: the guardians' 16 round the blocks and the three elders' 50 with their wander, as one box", () => {
  const zone = monumentZone(SEEN)!;
  assert.equal(ELDER_WANDER, 8);
  assert.deepEqual(zone, { minX: 3919 - 58, maxX: 3949 + 59, minZ: 11458 - 58, maxZ: 11469 + 59 });
  // Fewer than three elders known: the 50 from the blocks' box (an elder may be anywhere in it).
  const blocksOnly = monumentZone({ blocks: BLOCKS, guardians: [ELDERS[0]], elders: [ELDERS[0]] })!;
  assert.deepEqual(blocksOnly, { minX: 3904 - 50, maxX: 3968 + 50, minZ: 11424 - 50, maxZ: 11488 + 50 });
  assert.equal(monumentZone(null), null);
  // A guardian swum out of the monument (east of it, 130 off the middle): not the zone while the blocks are known; before any
  // block is, the guardians seen are the zone's sign.
  const roamer = { x: 4066.5, y: 55, z: 11456.5 };
  assert.deepEqual(monumentZone({ ...SEEN, guardians: [...ELDERS, roamer] }), zone);
  const noBlocks = monumentZone({ blocks: null, guardians: [roamer], elders: [] })!;
  assert.ok(inside(noBlocks, roamer.x, roamer.z));
});

/** A client's world as monumentNear reads it: the monument's chunks with prismarine in their sections from y 32 and 48, and entities. */
const clientWith = (entities: Array<{ name: string; x: number; y: number; z: number }>): Parameters<typeof zoneNear>[0] => {
  const section = { palette: [7] };
  return {
    registry: { blocksByName: { prismarine: { minStateId: 7, maxStateId: 7, defaultState: 7 } } },
    game: { minY: -64 },
    entity: { position: new Vec3(3790, 62, 11456) },
    entities: Object.fromEntries(entities.map((e, i) => [i, { name: e.name, position: new Vec3(e.x, e.y, e.z) }])),
    world: {
      getColumn: (cx: number, cz: number) =>
        cx * 16 >= BLOCKS.minX && cx * 16 < BLOCKS.maxX && cz * 16 >= BLOCKS.minZ && cz * 16 < BLOCKS.maxZ ? { sections: [null, null, null, null, null, null, section, section] } : { sections: [] }
    }
  } as unknown as Parameters<typeof zoneNear>[0];
};

test("the zone near a way's end: a guardian swum out of the monument does not take the end in when the monument's blocks are further out", () => {
  // Drill 8: the end (4082, 11456), 114 east of the monument's blocks; a guardian swum out to 16 west of it, two elders tracked.
  const end = { x: 4082, y: 62, z: 11456 };
  const bot = clientWith([{ name: "guardian", x: 4066.5, y: 55, z: 11460 }, { name: "elder_guardian", ...ELDERS[1] }, { name: "elder_guardian", ...ELDERS[2] }]);
  const zone = zoneNear(bot, end)!;
  assert.ok(!inside(zone, end.x, end.z), JSON.stringify(zone));
  assert.ok(inside(zone, MIDDLE.x, MIDDLE.z) || zone.minX <= MIDDLE.x, JSON.stringify(zone));
  // A guardian with no monument within the look and its span: its 16 as 4o2 read them.
  const alone = clientWith([{ name: "guardian", x: 4400, y: 55, z: 11460 }]);
  const lone = zoneNear(alone, { x: 4410, y: 62, z: 11456 })!;
  assert.ok(inside(lone, 4410, 11456));
  assert.equal(zoneNear(clientWith([]), { x: 4410, y: 62, z: 11456 }), null);
});

test("an end in the zone moves out to its edge on the side the bot comes from; one outside stays; the bot inside, the edge nearest it", () => {
  const zone = monumentZone(SEEN)!;
  // From the west, level with the middle: out at x 3860.5 (a block out of minX 3861).
  const west = outToEdge(zone, MIDDLE, { x: 3700, z: 11456.5 });
  assert.deepEqual(west, { x: 3860.5, z: 11456.5 });
  assert.ok(!inside(zone, west.x, west.z));
  // From the north-east at a slant: on the line from the end to the bot, outside, and nearer the bot than the end is.
  const from = { x: 4100, z: 11300 };
  const ne = outToEdge(zone, MIDDLE, from);
  assert.ok(!inside(zone, ne.x, ne.z), JSON.stringify(ne));
  const cross = (ne.x - MIDDLE.x) * (from.z - MIDDLE.z) - (ne.z - MIDDLE.z) * (from.x - MIDDLE.x);
  assert.ok(Math.abs(cross) / Math.hypot(from.x - MIDDLE.x, from.z - MIDDLE.z) < 1.5, "on the line");
  // Every point of the way from there to the bot is out of the zone.
  for (let i = 0; i <= 50; i++) assert.ok(!inside(zone, ne.x + ((from.x - ne.x) * i) / 50, ne.z + ((from.z - ne.z) * i) / 50));
  // Outside: kept as it is (the same object).
  const out = { x: 4100, z: 11456, y: 63 };
  assert.equal(outToEdge(zone, out, from), out);
  assert.equal(outToEdge(null, MIDDLE, from), MIDDLE);
  // The bot inside too: the edge nearest the bot, the shortest way out (a bot a block in the west edge goes out west, not to
  // the east edge nearest the end).
  const inner = outToEdge(zone, { x: 3990.5, z: 11456.5 }, { x: 3863, z: 11456 });
  assert.deepEqual(inner, { x: 3860.5, z: 11456.5 });
});

test("the tunnel's leg down: its end at the column, or within the spread round it when tried wider", () => {
  const goal = new GoalDownTo(3862, 13, 11456);
  assert.ok(goal.isEnd({ x: 3863, y: 13, z: 11455 }));
  assert.ok(!goal.isEnd({ x: 3867, y: 12, z: 11460 }));
  assert.ok(!goal.isEnd({ x: 3862, y: 14, z: 11456 }));
  goal.spread = 4;
  // Drill 9 rep 3: the pathfinder took the bot 5 east and 4 south to y 12 round what lay under the column.
  assert.ok(goal.isEnd({ x: 3866, y: 12, z: 11460 }));
  assert.ok(!goal.isEnd({ x: 3867, y: 12, z: 11460 }));
});

test("a leg across at the bot's height toward the column when no way down: only out of the elders' reach all along it", () => {
  // Drill 10: an aquifer two under the feet at (3860, 18, 11455); 6 east at y 18 is still out of their reach (with the wander).
  const from = { x: 3860.6, y: 18, z: 11455.5 };
  const across = acrossOutOfReach(SEEN, from, MIDDLE, 6)!;
  assert.ok(Math.abs(Math.hypot(across.x - from.x, across.z - from.z) - 6) < 1e-9);
  for (let i = 0; i <= 12; i++) {
    const p = { x: from.x + ((across.x - from.x) * i) / 12, y: 18, z: from.z + ((across.z - from.z) * i) / 12 };
    assert.ok(far(p) > ELDER_REACH, JSON.stringify(p));
  }
  // Further in at that height: in their reach, none.
  assert.equal(acrossOutOfReach(SEEN, { x: 3880, y: 18, z: 11456 }, MIDDLE, 6), null);
  // Deep under it: on.
  assert.ok(acrossOutOfReach(SEEN, { x: 3880, y: -20, z: 11456 }, MIDDLE, 6));
  assert.equal(acrossOutOfReach(SEEN, { x: MIDDLE.x, y: -20, z: MIDDLE.z }, MIDDLE, 6), null);
});

test("the way down's spot: out of the zone near its edge point, where the bot is; farther off or inside, the edge point", () => {
  const zone = monumentZone(SEEN)!;
  // Drill 8: the bot out of the zone at 3858 after a dive cut for air, the edge moved east with an elder: down where it is.
  assert.deepEqual(diveSpot(zone, MIDDLE, { x: 3858.3, z: 11457.6 }), { x: 3858.5, z: 11457.5 });
  assert.equal(DIVE_SLACK, 16);
  assert.deepEqual(diveSpot(zone, MIDDLE, { x: 3845.7, z: 11456.5 }), { x: 3845.5, z: 11456.5 }); // 15 off the edge point 3860.5
  // Farther out: the edge point (outToEdge's), as from afar.
  assert.deepEqual(diveSpot(zone, MIDDLE, { x: 3800, z: 11456.5 }), outToEdge(zone, MIDDLE, { x: 3800, z: 11456.5 }));
  // Inside the zone: its nearest edge.
  assert.deepEqual(diveSpot(zone, MIDDLE, { x: 3863, z: 11456 }), outToEdge(zone, MIDDLE, { x: 3863, z: 11456 }));
  // A target out of the zone stays.
  const out = { x: 4100, z: 11456 };
  assert.deepEqual(diveSpot(zone, out, { x: 4090, z: 11456 }), out);
});

test("the depth out of the elders' 50: under the middle y -16 (their wander kept), and every elder 50 or more from the feet there", () => {
  const top = reachTop(SEEN, MIDDLE.x, MIDDLE.z)!;
  assert.equal(top, -16);
  for (let x = 3860; x <= 4010; x += 5) {
    for (let z = 11400; z <= 11530; z += 5) {
      const t = reachTop(SEEN, x, z);
      if (t === null) {
        assert.ok(far({ x, y: 40, z }) > ELDER_REACH, `out of reach at (${x}, ${z})`);
        continue;
      }
      assert.ok(far({ x, y: t, z }) > ELDER_REACH, `(${x}, ${t}, ${z}): ${far({ x, y: t, z })}`);
    }
  }
  // Out of the zone: no bound.
  assert.equal(reachTop(SEEN, 4100, 11456), null);
  assert.equal(reachTop(null, MIDDLE.x, MIDDLE.z), null);
  // From the blocks alone (no elder known): from their lowest section, lower than the elders' own.
  const blocksOnly = reachTop({ blocks: BLOCKS, guardians: [], elders: [] }, MIDDLE.x, MIDDLE.z)!;
  assert.ok(blocksOnly <= top, `${blocksOnly} <= ${top}`);
  // A tunnel: the lowest along it.
  const from = { x: 3860.5, z: 11456.5 };
  const tt = tunnelTop(SEEN, from, MIDDLE)!;
  for (let i = 0; i <= 40; i++) {
    const p = { x: from.x + ((MIDDLE.x - from.x) * i) / 40, y: tt, z: from.z + ((MIDDLE.z - from.z) * i) / 40 };
    assert.ok(far(p) > ELDER_REACH, JSON.stringify(p));
  }
});

test("a start's column under the monument: down at the zone's edge on the bot's side, the tunnel under the elders' 50; out of the zone, none", () => {
  const plan = outsidePlan(SEEN, MIDDLE, { x: 3700, z: 11456 }, 39)!;
  assert.deepEqual(plan.at, { x: 3860.5, z: 11456.5 });
  assert.ok(plan.y <= (reachTop(SEEN, MIDDLE.x, MIDDLE.z) ?? Infinity));
  for (let i = 0; i <= 40; i++) {
    const p = { x: plan.at.x + ((MIDDLE.x - plan.at.x) * i) / 40, y: plan.y, z: plan.at.z + ((MIDDLE.z - plan.at.z) * i) / 40 };
    assert.ok(far(p) > ELDER_REACH, JSON.stringify(p));
  }
  // The shaft at the point: out of reach from the sea bed down.
  for (let y = 40; y >= plan.y; y--) assert.ok(far({ x: plan.at.x, y, z: plan.at.z }) > ELDER_REACH, `shaft at y ${y}`);
  // A column in the zone's corner, out of every elder's reach: 4 under its bed.
  const corner = outsidePlan(SEEN, { x: 3871.5, z: 11410.5 }, { x: 3700, z: 11300 }, 40)!;
  assert.equal(corner.y, 36);
  // Out of the zone: none.
  assert.equal(outsidePlan(SEEN, { x: 4100, z: 11456 }, { x: 3700, z: 11456 }, 40), null);
  assert.equal(outsidePlan(null, MIDDLE, { x: 3700, z: 11456 }, 40), null);
});

test("below the ground by the zone: over the depth the column needs, the tunnel on from there; under it or far off, the walk as ever", () => {
  // Drill 6: the dive's sealed hole at the edge, its tunnel's way down failed at y 18.
  const hole = { x: 3862.7, y: 18, z: 11456.5 };
  const on = belowPlan(SEEN, MIDDLE, hole, 39);
  assert.ok(on !== "below" && on.dug);
  assert.deepEqual(on.at, { x: hole.x, z: hole.z });
  for (let i = 0; i <= 40; i++) {
    const p = { x: hole.x + ((MIDDLE.x - hole.x) * i) / 40, y: on.y, z: hole.z + ((MIDDLE.z - hole.z) * i) / 40 };
    assert.ok(far(p) > ELDER_REACH, JSON.stringify(p));
  }
  // Deep enough already (the tunnel's level): the walk on at its own level.
  assert.equal(belowPlan(SEEN, MIDDLE, { ...hole, y: on.y }, 39), "below");
  // In a cave of its own far from the zone: as ever.
  assert.equal(belowPlan(SEEN, MIDDLE, { x: 3700, y: 18, z: 11456 }, 39), "below");
});

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const blocks = new Map<string, Block>();
const make = (name: string): Block => {
  let b = blocks.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    blocks.set(name, b);
  }
  return b;
};
const at = (name: string, p: Vec3): Block => Object.assign(Object.create(Object.getPrototypeOf(make(name))), make(name), { position: p.clone() }) as Block;
const sea = (p: Vec3): Block => (p.y <= 50 ? at("stone", p) : p.y <= 62 ? at("water", p) : at("air", p));

test("the boat's way round a zone to avoid: none of its cells in it; without it, straight through", () => {
  const zone = { minX: 20, maxX: 40, minZ: -12, maxZ: 12 };
  const straight = boatRoute(sea, { x: 0.5, z: 0.5 }, { x: 60.5, z: 0.5 }, 62);
  assert.ok(straight?.reached);
  assert.ok(straight!.cells.some((c) => inside(zone, c.x, c.z)), "straight through");
  const round = boatRoute(sea, { x: 0.5, z: 0.5 }, { x: 60.5, z: 0.5 }, 62, 1.5, 72, 60000, zone);
  assert.ok(round?.reached, JSON.stringify(round?.left));
  assert.ok(!round!.cells.some((c) => inside(zone, c.x, c.z)), "round it");
});

test("a boat's leg by the zone: out from deep in it, round it from its edge band, the end moved out; never sent 0 blocks", () => {
  // Drill 2's ride zone (the blocks' 50 while an elder was beyond the client's tracking).
  const zone = { minX: 3854, maxX: 4018, minZ: 11374, maxZ: 11538 };
  const east = { x: 4082, z: 11456 };
  // Deep in it: straight out to the nearest edge.
  const deep = legByZone(zone, { x: 3936.5, z: 11456.5 }, east, true);
  assert.equal(deep.exit, true);
  assert.ok(!inside(zone, deep.aim.x, deep.aim.z));
  // 0.3 inside a zone grown since the last look (the case that looped leg after leg, "out to its edge" 0.8 off): no exit,
  // round the zone less its band, the boat's cell outside what the route avoids, the corner more than 4 off.
  const band = { x: 3854.3, z: 11528.7 };
  const fromBand = legByZone(zone, band, east, true);
  assert.equal(fromBand.exit, false);
  assert.ok(fromBand.avoid && !inside(fromBand.avoid, Math.floor(band.x) + 0.5, Math.floor(band.z) + 0.5), JSON.stringify(fromBand.avoid));
  assert.ok(fromBand.corner && Math.hypot(fromBand.corner.x - band.x, fromBand.corner.z - band.z) > 4, JSON.stringify(fromBand.corner));
  // At a corner already (the ride stopped 2.5 off it): the next corner or the end, not the same corner again.
  const corner = { x: zone.maxX + 1.5, z: zone.maxZ + 1.5 };
  const atCorner = legByZone(zone, { x: corner.x - 2.1, z: corner.z - 1.4 }, east, true);
  assert.ok(Math.hypot(atCorner.aim.x - corner.x, atCorner.aim.z - corner.z) > 4, JSON.stringify(atCorner.aim));
  // The end in the zone: moved out to its edge on the boat's side; with endOut off, left (and no way round to it).
  const moved = legByZone(zone, { x: 3790.5, z: 11456.5 }, { x: 3936, z: 11456 }, true);
  assert.deepEqual(moved.goal, { x: 3853.5, z: 11456.5 });
  assert.equal(moved.aim, moved.goal);
  const kept = legByZone(zone, { x: 3790.5, z: 11456.5 }, { x: 3936, z: 11456 }, false);
  assert.deepEqual(kept.goal, { x: 3936, z: 11456 });
  assert.equal(kept.avoid, null);
  // No zone: as 7m.
  const none = legByZone(null, { x: 0, z: 0 }, east, true);
  assert.equal(none.aim, east);
  assert.equal(none.avoid, null);
});

type FakeBot = EventEmitter & { registry: unknown; entity: { id: number; effects: Record<number, { id: number; amplifier: number; duration: number }> } };
const fakeBot = (amplifier: number | null, duration = 6000): FakeBot =>
  Object.assign(new EventEmitter(), {
    registry: { effectsByName: { MiningFatigue: { id: 3 } } },
    entity: { id: 1, effects: (amplifier === null ? {} : { 3: { id: 3, amplifier, duration } }) as FakeBot["entity"]["effects"] }
  });

test("Mining Fatigue known: its level and time left (the packet's time kept), the observation's line, the refusal of a dig under III", () => {
  const bot = fakeBot(2);
  watchFatigue(bot as unknown as Bot);
  bot.emit("entityEffect", { id: 1 }, { id: 3, duration: 6000 });
  assert.deepEqual(fatigueOf(bot as unknown as Bot, Date.now() + 10_000), { level: 3, secondsLeft: 290 });
  // No time kept for the packet: its duration as it came.
  assert.deepEqual(fatigueOf(fakeBot(2, 3000) as unknown as Bot), { level: 3, secondsLeft: 150 });
  assert.equal(fatigueOf(fakeBot(null) as unknown as Bot), null);
  assert.equal(timeWords(290), "4 min 50 s");
  assert.equal(timeWords(120), "2 min");
  assert.equal(timeWords(35), "35 s");
  const line = fatigueLine({ level: 3, secondsLeft: 290 });
  assert.equal(
    line,
    "MINING FATIGUE III, 4 min 50 s left: digging is near impossible (a block takes hundreds of times as long; under water the air runs out long before it breaks). Elder guardians give it to every player within 50 blocks (an ocean monument), again each minute while you stay within 50: get out of their 50 and let it run out before you dig."
  );
  assert.match(fatigueLine({ level: 1, secondsLeft: 30 }), /^MINING FATIGUE I, 30 s left: digging is slow\. /);
  assert.equal(fatigueLine(null), "");
  const refused = fatigueRefusal(fakeBot(2, 5800) as unknown as Bot, "diving to (1, -10, 2)", true);
  assert.equal(
    refused,
    "diving to (1, -10, 2): not begun under Mining Fatigue III (4 min 50 s left), with which a block takes hundreds of times as long to dig and the air runs out first. It comes from elder guardians within 50 blocks: get out of their 50 and let it run out first"
  );
  assert.equal(fatigueRefusal(fakeBot(2) as unknown as Bot, "diving", false), null, "the knob off");
  assert.equal(fatigueRefusal(fakeBot(1) as unknown as Bot, "diving", true), null, "II: slow, not refused");
  assert.equal(fatigueRefusal(fakeBot(null) as unknown as Bot, "diving", true), null);
  // A death ends it: the effect mineflayer keeps after the respawn is not read; a new packet after it is.
  const dead = fakeBot(2);
  watchFatigue(dead as unknown as Bot);
  dead.emit("entityEffect", { id: 1 }, { id: 3, duration: 6000 });
  dead.emit("death");
  assert.equal(fatigueOf(dead as unknown as Bot, Date.now() + 1000), null);
  assert.equal(fatigueRefusal(dead as unknown as Bot, "diving", true), null);
  const again = Date.now();
  while (Date.now() === again) {
    // the next packet a millisecond after the death
  }
  dead.entity.effects[3] = { id: 3, amplifier: 2, duration: 5999 };
  dead.emit("entityEffect", { id: 1 }, { id: 3, duration: 5999 });
  assert.equal(fatigueOf(dead as unknown as Bot)?.level, 3);
});

test("the observation's text: the fatigue line right under the health line", () => {
  const fatigue = fatigueLine({ level: 3, secondsLeft: 290 });
  const lines = renderObservation(fakeObservation({ fatigue })).split("\n");
  const i = lines.indexOf(fatigue);
  assert.ok(i > 0, lines.join("\n"));
  assert.match(lines[i - 1], /^Health /);
  assert.ok(!renderObservation(fakeObservation()).includes("MINING FATIGUE"));
});
