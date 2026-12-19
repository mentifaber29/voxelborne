// Round 17e (docs/phases/17e.md): the pure decisions of z17d-s5's fix. The guard's flight rule (lavaGuard.ts
// FLIGHT_HURTING_FALL: in the low-health and the group's flight a fall that hurts at all is held back, a step off the body
// announced aside), the cave lock's stand (caveFlight.ts heldByCaveLock, caveStandTarget), and the place (the fixture
// 17e-z17d-s5-stair: the ledge in the cave's mouth, the stone at y 48 the flight ran on, the hole 4 deep beside it, the red
// sandstone it meant to jump onto).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, inCaveAt } from "./bareCave";
import { HELD_WITHIN, STAND_GONE, STAND_NEAR, caveStandTarget, heldByCaveLock } from "./caveFlight";
import { FLIGHT_HURTING_FALL, FLIGHT_WORST_FALL, HURTING_FLIGHTS, fallOver, flightWorstFall, harmingFall, installLavaGuard, lavaGuardKnobs } from "./lavaGuard";
import { setReacting } from "./reacting";
import { keysOf, labBot } from "./testing/jumpLab";
import { siteWorld } from "./testing/siteWorld";
import { reachableCells } from "./reflexes";
import { withCells } from "./testing/stair16o";
import { readSite, siteLookup } from "./testing/siteFixture";

function withKnob<T>(on: boolean, run: () => T): T {
  const before = lavaGuardKnobs.flightHurting;
  lavaGuardKnobs.flightHurting = on;
  try {
    return run();
  } finally {
    lavaGuardKnobs.flightHurting = before;
  }
}

test("17e: the flight's worst fall: 4 in the low-health and the group's flight with the knob on, 12r's 7 in the creeper's run, the swim from drowned, a step off announced, and the line", () => {
  withKnob(true, () => {
    assert.deepEqual([...HURTING_FLIGHTS].sort(), ["flee", "flee_group"]);
    assert.equal(flightWorstFall("flee"), FLIGHT_HURTING_FALL);
    assert.equal(flightWorstFall("flee_group"), FLIGHT_HURTING_FALL);
    assert.equal(flightWorstFall("creeper_blast"), FLIGHT_WORST_FALL, "a drop of 4 to 6 is less than the blast");
    assert.equal(flightWorstFall("flee_drowned"), FLIGHT_WORST_FALL);
    assert.equal(flightWorstFall("flee", true), FLIGHT_WORST_FALL, "the clutch drop's take-off (expectStepOff): the owner's exception");
  });
  withKnob(false, () => assert.equal(flightWorstFall("flee"), FLIGHT_WORST_FALL, "the line"));
});

test("17e: the fall rule at z17d-s5's health 3 in the flight: the fall of 4 onto stone (1 damage) is held back, 3 not, 5.3 kills; on the line only the one that kills", () => {
  const line = { health: 3, reduction: 0, minY: -64, fallen: 0, worstFall: FLIGHT_WORST_FALL, halfOf: 20 };
  const fix = { ...line, worstFall: FLIGHT_HURTING_FALL };
  assert.equal(fallOver(line, 4, "stone"), null, "the line: 1 of 3 is under every rule");
  assert.equal(fallOver(fix, 4, "stone"), "flight");
  assert.equal(fallOver(fix, 3.5, "stone"), "flight", "a jump's height on a drop of 3 hurts 1");
  assert.equal(fallOver(fix, 3, "stone"), null, "the plugin's own drop: none");
  assert.equal(fallOver(fix, 4, "hay_block"), "flight", "hay takes 80% off, rounded up: 1 all the same");
  assert.equal(fallOver(fix, 6, "slime_block"), null, "slime takes it all");
  assert.equal(fallOver(fix, 5.3, "stone"), "kills");
  assert.equal(fallOver(line, 5.3, "stone"), "kills", "the jump's way the guard held in the run");
  assert.equal(harmingFall(fix), 4);
  assert.equal(harmingFall({ ...fix, fallen: 1 }), 3, "a fall under way counts");
  // At full health in the flight too: a fall that hurts is no way a flight runs.
  assert.equal(fallOver({ ...fix, health: 20 }, 4, "stone"), "flight");
  assert.equal(fallOver({ ...line, health: 20 }, 4, "stone"), null);
});

test("17e: the cave lock held the flight when a walk of it was refused and it got nowhere; the stand is against the one plain striker near", () => {
  assert.equal(heldByCaveLock(0, 0), false, "nothing refused");
  assert.equal(heldByCaveLock(1, 0.4), true);
  assert.equal(heldByCaveLock(3, HELD_WITHIN - 0.1), true);
  assert.equal(heldByCaveLock(1, HELD_WITHIN), false, "it got away: the flight's end as before");
  const plain = (e: { name: string }): boolean => e.name === "zombie" || e.name === "husk";
  const zombie = { id: 1, name: "zombie", distance: 6 };
  assert.equal(caveStandTarget([], plain), null);
  assert.equal(caveStandTarget([zombie], plain), zombie);
  assert.equal(caveStandTarget([zombie, { id: 2, name: "husk", distance: 7 }], plain), null, "two: no stand");
  assert.equal(caveStandTarget([zombie, { id: 3, name: "spider", distance: STAND_NEAR + 2 }], plain), zombie, "one beyond the attacker range is none of the danger (the run's spider 10 off)");
  assert.ok(STAND_NEAR < STAND_GONE);
  assert.equal(caveStandTarget([{ id: 4, name: "creeper", distance: 5 }], plain), null, "no stand against what blows");
  assert.equal(caveStandTarget([{ id: 5, name: "skeleton", distance: 5 }], plain), null, "nor what shoots");
});

// ---- the place ----------------------------------------------------------------------------------------------------------

const SITE = readSite("17e-z17d-s5-stair");
const place = siteLookup(SITE);
const at = (x: number, y: number, z: number): string => place(new Vec3(x, y, z))?.name ?? "none";
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => place(new Vec3(x, y, z));

test("17e: z17d-s5's place: the first stair's foot at (-7887, 50, 13578), the cave's mouth south of it, the ledge, the stone at y 48, the hole 4 deep beside it, the red sandstone over it", () => {
  // The first stair's foot (feet 50 on terracotta) and the cave's open cells at z 13579.
  assert.equal(at(-7887, 50, 13578), "air");
  assert.equal(at(-7887, 49, 13578), "terracotta");
  for (const x of [-7890, -7889, -7888, -7887]) assert.equal(at(x, 50, 13579), "air", `the mouth at ${x}`);
  // The red sandstone the flight's jump meant to land on, and the stone it ran on (feet 49).
  assert.equal(at(-7888, 49, 13579), "red_sandstone");
  assert.equal(at(-7890, 48, 13579), "stone");
  // The hole at x -7889 between them: open from 49 down to 45, the cave's floor at 44: a fall of 4 from the stone's top.
  for (let y = 45; y <= 49; y++) assert.equal(at(-7889, y, 13579), "air", `the hole at y ${y}`);
  assert.equal(at(-7889, 44, 13579), "stone");
  // The ledge the flight began on (feet 48 on stone) and the flight's one tower block (the death world's cobblestone).
  assert.equal(at(-7891, 47, 13580), "stone");
  assert.equal(at(-7891, 48, 13580), "cobblestone");
  // The ledge, the hole and the cave's floor are an open cave's (8u's test); the stair's foot is not.
  const isCave = caveCellTest(lookup);
  assert.ok(inCaveAt(isCave, lookup, -7890.2, 48, 13580.5), "the ledge (the tower block's cell as the flight met it is air: one more open cell)");
  assert.ok(inCaveAt(isCave, lookup, -7888.3, 45, 13579.3), "the landing");
  assert.ok(!inCaveAt(isCave, lookup, -7886.5, 50, 13576.5), "the stair two cells up from its foot");
});

test("17e: the open flight's search from the ledge (the place as the flight met it, the tower block out): on the line down into the cave, 30 and more across; under the cave lock it passes no open cave's cell, and finds none but the ledge", () => {
  const before = siteLookup(withCells(SITE, [{ x: -7891, y: 48, z: 13580, state: "minecraft:air" }]));
  const look = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => before(new Vec3(x, y, z));
  const isCave = caveCellTest(look);
  const pass = (x: number, y: number, z: number): boolean => !inCaveAt(isCave, look, x + 0.5, y, z + 0.5);
  const ledge = { x: -7891, y: 48, z: 13580 };
  const line = reachableCells(look, ledge, 2500, 48, { dry: true });
  assert.ok(line.some((c) => c.y === 45), "the cave's floor under the ledge (a drop of 3)");
  assert.ok(line.length > 100, `${line.length} cells on the line`);
  const locked = reachableCells(look, ledge, 2500, 48, { dry: true, pass });
  assert.deepEqual(locked.map((c) => `${c.x},${c.y},${c.z}`), ["-7891,48,13580"], "the ledge alone");
  // From the first stair's foot the stair up is the lock's way too (its cells are no cave's): the search goes up it.
  const foot = reachableCells(look, { x: -7887, y: 50, z: 13578 }, 2500, 48, { dry: true, pass });
  assert.ok(foot.some((c) => c.z <= 13566 && c.y >= 54), `up the stair: ${foot.length} cells`);
  assert.ok(!foot.some((c) => inCaveAt(isCave, look, c.x + 0.5, c.y, c.z + 0.5)), "none in the cave");
});

// ---- the momentum at the stone's rim (the guard) ------------------------------------------------------------------------

/**
 * The run's steering from the plugin's let-go in the air on (the server test's reproduction, its tick log: the take-off of the
 * plugin's jump east at (-7889.49, 49, 13579.68) with 0.02 east, every key let go the tick after, the jump coming down short
 * over the stone (-7890, 48, 13579), forward, jump and sprint pressed again as it comes down onto the stone's rim): the keys
 * the steering sets after each tick, its look (the yaw, mineflayer's), from the state after the take-off's tick.
 */
const RUN_STEER: Array<[string, number]> = [
  ["", -1.534], ["", -1.568], ["", -1.6], ["", -1.631], ["", -1.662], ["", -1.691], ["fj", -1.696],
  ["fjs", -1.699], ["fjs", -1.704], ["fjs", -1.71], ["fjs", -1.717], ["fjs", -1.728], ...Array<[string, number]>(30).fill(["fjs", -1.73])
];

/** The run's speed across at the take-off, and less and more (the lab finds the line over the rim from 0.85 of it on). */
const SCALES = [0.9, 1, 1.25, 1.5];

function replayAtTheRim(scale: number, knob: boolean): { lowest: number; said: string[]; track: string[] } {
  const world = siteWorld(SITE, (_x, y) => (y < 42 ? "minecraft:stone" : "minecraft:air"));
  const bot = labBot(world as never, new Vec3(-7889.38, 49.42, 13579.57), -1.534, { health: 3 });
  bot.entity.onGround = false;
  bot.entity.velocity = new Vec3(0.063 * scale, 0.333, -0.063 * scale);
  setReacting(bot, "flee");
  const before = lavaGuardKnobs.flightHurting;
  lavaGuardKnobs.flightHurting = knob;
  const g = installLavaGuard(bot, { hookEmit: false });
  const said: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => said.push(w)) as never);
  let lowest = 99;
  const track: string[] = [];
  try {
    for (const [k, yaw] of RUN_STEER) {
      bot.entity.yaw = yaw;
      for (const [c, key] of [["forward", "f"], ["jump", "j"], ["sprint", "s"]] as const) bot.setControlState(c, k.includes(key));
      g.settle();
      bot.tick();
      const p = bot.entity.position;
      lowest = Math.min(lowest, p.y);
      track.push(`${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${keysOf(bot)}`);
    }
  } finally {
    setReacting(bot, null);
    lavaGuardKnobs.flightHurting = before;
  }
  return { lowest, said, track };
}

test("17e: the run's keys over the stone's rim at health 3 in the flight (the run's speed, a tenth less, a quarter and a half more): the line's guard lets the box past the rim and the fall of 4 be; the fix's stops it on the stone", () => {
  for (const scale of SCALES) {
    const line = replayAtTheRim(scale, false);
    assert.ok(line.lowest < 45.5, `the line at ${scale}: lowest ${line.lowest.toFixed(2)}
${line.track.slice(0, 16).join(" | ")}`);
    const fix = replayAtTheRim(scale, true);
    assert.ok(fix.lowest >= 48.99, `the fix at ${scale}: lowest ${fix.lowest.toFixed(2)}
${fix.track.slice(0, 16).join(" | ")}
${fix.said.join(" ; ")}`);
    // Held for the flight's rule at the run's speeds; at a half more the jump's own fall kills first.
    assert.ok(fix.said.some((w) => /would fall \d\.\d (in a flight, more than it may \(3\)|to its death)/.test(w)), fix.said.join(" ; "));
    if (scale <= 1.25) assert.ok(fix.said.some((w) => /would fall 4\.\d in a flight, more than it may \(3\)/.test(w)), `${scale}: ${fix.said.join(" ; ")}`);
  }
});
