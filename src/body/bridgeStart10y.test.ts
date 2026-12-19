// Round 10y (docs/phases/10y.md): z10o-s4's death (line e7f13b9, 106.6 min, "tried to swim in lava"). The walk to a lava
// bridge's shore, (2346, 66, 467), a block of the bot's own over the void beyond a hole one wide (2346, 65, 466) open 34
// down to the lava sea: its plan a simple jump from 465 to 467. The plugin pressed the jump at the rim; the step guard (nav.ts
// keepStepsOnTheirLanding) weighed the jump with its keys held as overshooting the lone block, and its "a step instead"
// (the key for one tick, then let go) with the jump mineflayer had queued for the plugin's press (setControlState queues one,
// the physics' state copies it): the look jumped and landed, the guard let go of the jump with its queue, and the body
// stepped off the rim. Offline: the fixture read after the death (10y-z10o-s4-bridge) as the client's world, mineflayer's
// physics and the plugin's walk emulated (testing/jumpLab.ts), the guards on as setupNavigation sets them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { keepStepsOnTheirLanding, stepLanding } from "./nav";
import { emulateWalk, labBot, labWorld, ON_GROUND_VY, type LabWorld, type PhysicsBot } from "./testing/jumpLab";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

const world = siteWorld(readSite("10y-z10o-s4-bridge"), () => "minecraft:air") as unknown as LabWorld;
const NETHER = { game: { dimension: "minecraft:the_nether" } };
const WALK = { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
const node = (x: number, y: number, z: number, parkour = false): Vec3 => Object.assign(new Vec3(x + 0.5, y, z + 0.5), { parkour });
/** The walk to the shore as the plugin planned it in the run: onto 465, then the simple jump to 467. */
const SHORE_PLAN = [node(2346, 66, 465), node(2346, 66, 467, true)];

/** The body on the walk's line at `z`, facing south (+z: mineflayer's yaw looks along (-sin, -cos)), at `vz` a tick. */
function atTheRim(z: number, vz: number): PhysicsBot {
  const bot = labBot(world, new Vec3(2346.5, 66, z), Math.PI, NETHER);
  bot.entity.velocity = new Vec3(0, ON_GROUND_VY, vz);
  return bot;
}

test("the fixture: the crown's end as the run left it (the bot's five blocks, the hole open down to the lava sea)", () => {
  const name = (x: number, y: number, z: number): string => world.getBlock(new Vec3(x, y, z))?.name ?? "?";
  for (const [x, z] of [[2346, 465], [2347, 465], [2347, 466], [2346, 467], [2347, 467]]) assert.equal(name(x, 65, z), "cobbled_deepslate", `${x},65,${z}`);
  for (let y = 65; y > 31; y--) assert.match(name(2346, y, 466), /^(cave_)?air$/, `the hole at y ${y}`);
  assert.equal(name(2346, 31, 466), "lava");
  assert.match(name(2346, 65, 468), /^(cave_)?air$/, "nothing beyond the shore");
});

test("stepLanding: a step looked at with the jump mineflayer queued lands (the jump's landing); with the queue let go, off the rim", () => {
  // The rim of the hole at the walk's speed (466.2 and 466.31 at 0.215 a tick, as the run's walk came to it).
  for (const z of [466.2, 466.31]) {
    const bot = atTheRim(z, 0.215);
    (bot as unknown as { jumpQueued: boolean }).jumpQueued = true;
    assert.equal(stepLanding(bot, WALK, 4, 1), "lands", `${z}: the queued jump`);
    assert.equal(stepLanding(bot, WALK, 4, 1, false), "misses", `${z}: the step alone`);
    assert.equal(stepLanding(bot, WALK, 4, 1, true), "lands", `${z}: the queue given`);
  }
  // No queue: the look as before (the bot's own, none queued).
  const calm = atTheRim(466.31, 0.215);
  assert.equal(stepLanding(calm, WALK, 4, 1), "misses");
});

test("keepStepsOnTheirLanding: the plugin's jump at the hole's rim, judged to overshoot the lone block: the keys let go, not a step off the rim", () => {
  const bot = atTheRim(466.2, 0.215);
  const held: string[] = [];
  bot.on("step_held" as never, ((w: string) => held.push(w)) as never);
  const guard = keepStepsOnTheirLanding(bot, () => 4);
  // The plugin's keys that tick in the run's walk (its walk-jump, the jump queued by the press).
  bot.setControlState("forward", true);
  bot.setControlState("jump", true);
  assert.equal((bot as unknown as { jumpQueued: boolean }).jumpQueued, true);
  guard();
  assert.equal(bot.controlState.forward, false, `the step not taken: ${held.join("; ")}`);
  assert.equal((bot as unknown as { jumpQueued: boolean }).jumpQueued, false);
  assert.ok(held.some((h) => /the step would miss its landing; keys let go/.test(h)), held.join("; "));
  // And the body stays on the crown: the keys let go, the drift spent (the drift's hold is the tick's other guard).
  bot.tick();
  assert.ok(bot.entity.position.y > 65.9, `on the rim: ${bot.entity.position}`);
});

/** The walk to the shore from (x, z), the guards on: [lowest y, end, holds]. */
function walkToShore(x: number, z: number): { lowest: number; end: Vec3; held: string[]; track: string[] } {
  const bot = labBot(world, new Vec3(x, 66, z), 0, NETHER);
  const r = emulateWalk(bot, SHORE_PLAN.map((n) => Object.assign(n.clone(), { parkour: (n as Vec3 & { parkour?: boolean }).parkour })), 60, { guard: true, jumpHold: true });
  return { lowest: r.lowest, end: r.end, held: r.held, track: r.track };
}

test("the walk to the shore over the fixture: from the run's start and 45 round it (the six the line fell from among them), never off the rim, on the shore", () => {
  const starts: Array<[number, number]> = [[2346.6, 464.6]];
  for (let x = 2346.5; x <= 2346.701; x += 0.05) for (let z = 464.5; z <= 464.701; z += 0.025) starts.push([x, z]);
  for (const [x, z] of starts) {
    const r = walkToShore(x, z);
    assert.ok(r.lowest > 65.5, `from ${x.toFixed(2)},${z.toFixed(3)}: fell to ${r.lowest.toFixed(1)}\n${r.track.slice(0, 14).join("\n")}\n${r.held.join("\n")}`);
    assert.ok(Math.floor(r.end.z) === 467 || (r.end.z < 468.3 && r.end.z >= 467), `from ${x.toFixed(2)},${z.toFixed(3)}: on the shore's block, at ${r.end}`);
  }
});

test("the same shape in a plain place (stone, the lava 31 under the floor): the walk to the lone block beyond the hole lands", () => {
  const { world: plain, fill, set } = labWorld();
  fill(new Vec3(-4, 10, -12), new Vec3(8, 10, 8), "lava");
  // The ledge one thick at y 41 (feet 42): x 0..5 over z -8..-3, then the crown's end, the hole at (0, -1).
  fill(new Vec3(0, 41, -8), new Vec3(5, 41, -3), "stone");
  for (const [x, z] of [[0, -2], [1, -2], [1, -1], [0, 0], [1, 0]]) set(new Vec3(x, 41, z), "stone");
  // The run's start, and starts the line's guard fell from here (51 of 432 in the round's sweep, x 0.3..0.7, z -2.9..-2.3).
  for (const [x, z] of [[0.6, -2.4], [0.6, -2.375], [0.6, -2.5875], [0.5, -2.8125], [0.65, -2.3625], [0.4, -2.575], [0.7, -2.3375]]) {
    const bot = labBot(plain, new Vec3(x, 42, z), 0);
    const r = emulateWalk(bot, [node(0, 42, -2), node(0, 42, 0, true)], 60, { guard: true, jumpHold: true });
    assert.ok(r.lowest > 41.5, `from ${x},${z}: fell to ${r.lowest.toFixed(1)}\n${r.track.slice(0, 14).join("\n")}\n${r.held.join("\n")}`);
  }
});
