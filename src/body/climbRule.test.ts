// The climb rule (5l): no reflex builds the bot higher than three above the ground it started from,
// and none climbs while a shooter sees it; over every reflex that builds up.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import { BUILDS_UP, REFLEX_CLIMB_MAX, SHOOT_RANGE, builtTooHigh, climbBlocks, climbTop, mayStandAt, shooterSeeing } from "./climbRule";
import { holdReactionsToTheClimbRule } from "./nav";
import { setReacting } from "./reacting";

test("a reflex's climb ends three above the ground it started from: from the ground three blocks, from its own pillar what is left, from run D's 8 none (5l)", () => {
  assert.equal(REFLEX_CLIMB_MAX, 3, "three is out of a wither skeleton's reach (its attack box is its own 2.4 height)");
  assert.equal(climbTop(64), 67);
  assert.equal(climbBlocks(64, 64, 3), 3, "from the ground");
  assert.equal(climbBlocks(64, 66, 3), 1, "two up its own pillar already: one more");
  assert.equal(climbBlocks(64, 67, 3), 0, "on top of a climb: no higher (5l: a second climb from there made 6)");
  assert.equal(climbBlocks(74, 82, 3), 0, "run D's top, 8 above the fortress floor");
  assert.equal(climbBlocks(64, 64, 1), 1, "a one-block step from the ground");
  assert.ok(mayStandAt(64, 67) && !mayStandAt(64, 68), "the feet at 67 at most");
  assert.ok(mayStandAt(null, 200), "no reaction's ground known: no limit (a program's own pillar is the model's)");
});

test("every reflex that builds up is held to the rule: each step up in the reflexes' code is weighed against the ground first (5l)", () => {
  assert.deepEqual([...BUILDS_UP].sort(), ["break_off", "climb_away", "flee", "off_magma", "out_of_breath", "pillar_up"]);
  const dir = join(process.cwd(), "src/body");
  // 5w: the blaze cage's one step up onto a block on the spawner is a program's (the model's call), 2 above the room's floor, not a reflex's.
  // 11f: the tower beside an end crystal's pillar (crystalHand.ts) is a program's too: mc.smashCrystal, the model's call.
  // 11t: the walk's leg steps a block up off a floor by the lava (walkLegs.ts builtLeg): a program's walk, never a
  // reaction's (walkLegs.ts legsFit: no legs while a reflex steers).
  // w15: the steps up under a tall trunk (fellTree.ts) are a program's too: mc.collect, the model's call, taken down again at once.
  // mode3: the sand trap's one step up at the ring's last corner (sandTrap.ts) is a program's too: mc.buryWarden, the model's call.
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.includes(".test.") && !f.includes(".itest.") && !f.includes(".series.") && f !== "pillar.ts" && f !== "climbRule.ts" && f !== "blazeCage.ts" && f !== "crystalHand.ts" && f !== "fellTree.ts" && f !== "sandTrap.ts" && f !== "walkLegs.ts");
  assert.equal(readFileSync(join(dir, "walkLegs.ts"), "utf8").split("\n").filter((line) => /\bstepUp(OrWhy)?\(ctx/.test(line) && !/^\s*(import|export|\/\/|\*)/.test(line)).length, 1, "the leg's step up only");
  assert.equal(readFileSync(join(dir, "crystalHand.ts"), "utf8").split("\n").filter((line) => /\bstepUp(OrWhy)?\(ctx/.test(line) && !/^\s*(import|export|\/\/|\*)/.test(line)).length, 1, "the crystal's tower only");
  assert.equal(readFileSync(join(dir, "blazeCage.ts"), "utf8").split("\n").filter((line) => /\bstepUp(OrWhy)?\(ctx/.test(line) && !/^\s*(import|export|\/\/|\*)/.test(line)).length, 1, "the cage's lift only");
  assert.equal(readFileSync(join(dir, "fellTree.ts"), "utf8").split("\n").filter((line) => /\bstepUp(OrWhy)?\(ctx/.test(line) && !/^\s*(import|export|\/\/|\*)/.test(line)).length, 1, "the steps under a trunk only");
  assert.equal(readFileSync(join(dir, "sandTrap.ts"), "utf8").split("\n").filter((line) => /\bstepUp(OrWhy)?\(ctx/.test(line) && !/^\s*(import|export|\/\/|\*)/.test(line)).length, 1, "the sand trap's step up only");
  const calls: string[] = [];
  for (const file of files) {
    const lines = readFileSync(join(dir, file), "utf8").split("\n");
    lines.forEach((line, i) => {
      if (!/\bstepUp(OrWhy)?\(ctx/.test(line) || /^\s*(import|export|\/\/|\*)/.test(line)) return;
      calls.push(`${file}:${i + 1}`);
      const before = lines.slice(Math.max(0, i - 3), i + 1).join("\n");
      assert.match(before, /mayStandAt\(|climbBlocks\(/, `${file}:${i + 1} steps up without the climb rule: ${line.trim()}`);
    });
  }
  // The four: off_magma's step and climb_away's pillar (reflexes.ts), out_of_breath's climb (breath.ts), and (7h) the
  // pillar out of the reach of what strikes at hand (pillarUp.ts: the break-off's, the closed place's flight's). 11r: and
  // charge_hole's way back up out of its hole 2 deep (dragonCharge.ts), to the ground it began on.
  assert.equal(calls.filter((c) => c.startsWith("reflexes.ts")).length, 2, calls.join(", "));
  assert.equal(calls.filter((c) => c.startsWith("breath.ts")).length, 1, calls.join(", "));
  assert.equal(calls.filter((c) => c.startsWith("pillarUp.ts")).length, 1, calls.join(", "));
  assert.equal(calls.filter((c) => c.startsWith("dragonCharge.ts")).length, 1, calls.join(", "));
  assert.equal(calls.length, 5, `no other module steps the bot up: ${calls.join(", ")}`);
  // The pathfinder's towers in any reaction: the rule is on its moves (nav.ts).
  assert.match(readFileSync(join(dir, "nav.ts"), "utf8"), /keepOffLavaAndFire\(bot, movements\);\n\s+holdReactionsToTheClimbRule\(bot, movements\);/);
});

test("the pathfinder in a reaction: no tower or built stair above the top, none at all while a shooter sees the bot; walking up is not built; a program is not held (5l)", () => {
  const ground = 64;
  const from = { y: 66 };
  assert.equal(builtTooHigh(ground, from, { y: 67, toPlace: [{}] }, false), false, "a tower's block to stand at 67: the third");
  assert.equal(builtTooHigh(ground, { y: 67 }, { y: 68, toPlace: [{}] }, false), true, "the fourth");
  assert.equal(builtTooHigh(ground, { y: 64 }, { y: 65, toPlace: [{}] }, true), true, "any built step up while a shooter sees the bot");
  assert.equal(builtTooHigh(ground, { y: 70 }, { y: 71, toPlace: [] }, true), false, "stairs walked up, nothing placed");
  assert.equal(builtTooHigh(ground, { y: 70 }, { y: 70, toPlace: [{}] }, true), false, "a bridge at the same height");
  assert.equal(builtTooHigh(null, { y: 90 }, { y: 91, toPlace: [{}] }, true), false, "no reaction: the program's goTo");

  // The hook on the pathfinder's moves, with a fake bot and moves.
  const bot = { entities: {}, entity: { position: new Vec3(0.5, 66, 0.5) }, world: { raycast: () => null } } as unknown as Bot;
  type Move = { x: number; y: number; z: number; toPlace: unknown[] };
  // From any node: a tower up (a block placed, when towers are allowed), a walk on, a step up a stair (nothing placed).
  const plugin = {
    allow1by1towers: true,
    getNeighbors(this: { allow1by1towers: boolean }, n: { x: number; y: number; z: number }): Move[] {
      return [...(this.allow1by1towers ? [{ x: n.x, y: n.y + 1, z: n.z, toPlace: [{}] }] : []), { x: n.x + 1, y: n.y, z: n.z, toPlace: [] }, { x: n.x + 1, y: n.y + 1, z: n.z, toPlace: [] }];
    }
  };
  const movements = Object.create(plugin) as Movements;
  holdReactionsToTheClimbRule(bot, movements);
  const neighbours = (y: number): number[] => (movements as unknown as { getNeighbors(n: object): Move[] }).getNeighbors({ x: 0, y, z: 0 }).map((m) => m.y);
  assert.deepEqual(neighbours(67), [68, 67, 68], "no reaction: all moves");
  setReacting(bot, "flee", ground);
  assert.deepEqual(neighbours(66), [67, 66, 67], "the tower to 67: the third block, allowed");
  assert.deepEqual(neighbours(67), [67, 68], "from 67 the tower up is cut, the stair walked up is not");
  setReacting(bot, null);
  // A copy of the movements with towers off (archery's and combat's, Object.assign onto a new
  // object): the hook moves as the copy, not as the original it was put on.
  const copy = Object.assign(Object.create(Object.getPrototypeOf(movements)) as object, movements) as { allow1by1towers: boolean; getNeighbors(n: object): Move[] };
  copy.allow1by1towers = false;
  assert.deepEqual(copy.getNeighbors({ x: 0, y: 66, z: 0 }).map((m) => m.y), [66, 67], "the copy builds no tower");
});

test("a shooter sees the bot when nothing solid is between their eyes, within its range (5l)", () => {
  assert.deepEqual([SHOOT_RANGE.blaze, SHOOT_RANGE.ghast, SHOOT_RANGE.skeleton], [48, 64, 16]);
  const at = (name: string, x: number) => ({ id: x, name, position: new Vec3(x, 64, 0), height: 1.8 });
  let blocked = false;
  const bot = {
    entity: { position: new Vec3(0, 64, 0) },
    entities: { 1: at("blaze", 30), 2: at("skeleton", 20), 3: at("zombie", 5) },
    world: { raycast: () => (blocked ? { position: new Vec3(10, 65, 0) } : null) }
  } as unknown as Bot;
  assert.deepEqual(shooterSeeing(bot), { id: 30, name: "blaze", distance: 30 }, "the blaze at 30; the skeleton at 20 is past its 16");
  blocked = true;
  assert.equal(shooterSeeing(bot), null, "behind a wall");
});

test("near a fortress mc.pillar goes up 3 at most: its blocks in sight within 24 in the Nether (5n)", async () => {
  const { FORTRESS_NEAR, FORTRESS_PILLAR_MAX, fortressInSight } = await import("./climbRule");
  assert.equal(FORTRESS_PILLAR_MAX, 3);
  assert.equal(FORTRESS_NEAR, 24);
  const bricks = [new Vec3(15, 46, 0), new Vec3(5, 40, 0)];
  const fake = (dimension: string, found: Vec3[]): Bot =>
    ({
      entity: { position: new Vec3(0.5, 36, 0.5) },
      game: { dimension },
      registry: { blocksByName: { nether_bricks: { id: 1 }, nether_brick_fence: { id: 2 }, spawner: { id: 3 } } },
      findBlocks: (o: { maxDistance: number }) => (o.maxDistance === FORTRESS_NEAR ? found.slice() : []),
      blockAt: () => ({ name: "nether_bricks" })
    }) as unknown as Bot;
  // The nearest one in sight, by distance from the eyes.
  const seen = fortressInSight(fake("the_nether", bricks), () => true);
  assert.deepEqual(seen, { name: "nether_bricks", distance: 6 });
  // The nearer one hidden: the next.
  assert.deepEqual(fortressInSight(fake("the_nether", bricks), (c) => c.x === 15), { name: "nether_bricks", distance: 17 });
  // None in sight, none found, not in the Nether.
  assert.equal(fortressInSight(fake("the_nether", bricks), () => false), null);
  assert.equal(fortressInSight(fake("the_nether", []), () => true), null);
  assert.equal(fortressInSight(fake("overworld", bricks), () => true), null);
});
