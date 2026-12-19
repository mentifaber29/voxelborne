// The boat descent on the server (5t): mc.boatDown from a Nether ledge finds the edge itself, places
// the boat, rides it down, gets out and picks the boat up again; refuses over lava, beside fire and
// with the bottom out of sight (the vanilla profile), and where there is no drop. The site is a
// shaft built by command in the Nether (testing/boatShaft.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { boatDown, boatDownEvents, boatWorldOf, botView } from "./boatDrop";
import { planRide } from "./boatPhysics";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { SHAFT, buildShaft, fillNether, releaseShaft, shaftEdge } from "./testing/boatShaft";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
/** Toward the shaft's floor (its height known): the landing may be down there, under the Nether's default floor of y 34 (boatDrop's landingFloor). */
const FLOOR = { x: SHAFT.ledgeX + 3, y: SHAFT.floorY + 1, z: SHAFT.z };

before(async () => {
  arena = await openArena("BoatDownBot");
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await releaseShaft(arena);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  setPerception(arena.bot, OPEN);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
});

/** Two boats and a sword, as the Nether kit carries them; full health. */
async function kit(): Promise<void> {
  await arena.cmd("give {bot} minecraft:oak_boat 2");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => inventoryCount(arena.bot, "oak_boat") === 2 && inventoryCount(arena.bot, "iron_sword") === 1, "two boats and a sword", 5000);
  await sleep(500);
}

const outcome = (p: Promise<unknown>): Promise<string> =>
  p.then(
    (r) => `ok ${JSON.stringify(r)}`,
    (e: unknown) => `${e instanceof ActionError ? e.code : "error"}: ${e instanceof Error ? e.message : String(e)}`
  );

for (const h of [10, 20, 40]) {
  test(`${h} down onto netherrack: the edge found, the boat placed, ridden off, no damage, the bot at the bottom, the boat back`, async (t) => {
    const top = await buildShaft(arena, h, "netherrack");
    await kit();
    const bot = arena.bot;
    const cursor = boatDownEvents(bot).length;
    const health = bot.health;
    const result = await boatDown(arena.body.context(), { toward: FLOOR });
    t.diagnostic(`${JSON.stringify(result)} | ${boatDownEvents(bot).slice(cursor).join(" | ")}`);
    assert.equal(result.descended, true);
    assert.ok(Math.abs(result.height - h) < 0.2, `height ${result.height}`);
    assert.equal(result.healthAfter, health, `health ${health} -> ${result.healthAfter}`);
    assert.ok(Math.abs(bot.entity.position.y - (SHAFT.floorY + 1)) < 0.6, `at the bottom: y ${bot.entity.position.y.toFixed(2)} (from ${top})`);
    assert.equal(result.boatBack, true);
    assert.equal(inventoryCount(bot, "oak_boat"), 2, "both boats carried again");
  });
}

test("a ridge one block wide (no floor behind the edge block across it): placed from beside the edge block, turned to the way off in the boat, down 20 to the south, no damage, the boat back", async (t) => {
  const top = await buildShaft(arena, 20, "netherrack");
  // The ledge cut down to one row at z 4000: open to the north and the south.
  await fillNether(arena, { x: SHAFT.x0 + 1, y: top - 1, z: SHAFT.z0 + 1 }, { x: SHAFT.ledgeX, y: top - 1, z: SHAFT.z - 1 }, "minecraft:air");
  await fillNether(arena, { x: SHAFT.x0 + 1, y: top - 1, z: SHAFT.z + 1 }, { x: SHAFT.ledgeX, y: top - 1, z: SHAFT.z1 - 1 }, "minecraft:air");
  await kit();
  const bot = arena.bot;
  const cursor = boatDownEvents(bot).length;
  const health = bot.health;
  const said = await outcome(boatDown(arena.body.context(), { toward: { x: SHAFT.ledgeX - 3, y: SHAFT.floorY + 1, z: SHAFT.z1 - 2 } }));
  const events = boatDownEvents(bot).slice(cursor);
  t.diagnostic(`${said} | ${events.join(" | ")}`);
  assert.match(said, /^ok /);
  assert.ok(events.some((e) => /going south/.test(e)), "off the south side");
  assert.ok(bot.entity.position.z > SHAFT.z + 1 && Math.abs(bot.entity.position.y - (SHAFT.floorY + 1)) < 0.6, `at the bottom south of the ridge: ${bot.entity.position}`);
  assert.equal(bot.health, health);
  assert.equal(inventoryCount(bot, "oak_boat"), 2);
});

test("an edge of soul sand (top 0.875), standing on soul sand behind it: the boat placed on it, 20 down, the boat back (5t run 6: placed nothing on soul sand)", async (t) => {
  const top = await buildShaft(arena, 20, "netherrack");
  // The ledge's last two rows soul sand: the edge block and the one the bot stands on.
  await fillNether(arena, { x: SHAFT.ledgeX - 1, y: top - 1, z: SHAFT.z0 + 1 }, { x: SHAFT.ledgeX, y: top - 1, z: SHAFT.z1 - 1 }, "minecraft:soul_sand");
  await kit();
  const bot = arena.bot;
  await eventually(() => Math.abs(bot.entity.position.y - (top - 0.125)) < 0.05 && bot.entity.onGround, "standing on the soul sand", 5000);
  const cursor = boatDownEvents(bot).length;
  const health = bot.health;
  const said = await outcome(boatDown(arena.body.context(), { toward: FLOOR }));
  const events = boatDownEvents(bot).slice(cursor);
  t.diagnostic(`${said} | ${events.join(" | ")}`);
  assert.match(said, /^ok /);
  assert.ok(Math.abs(bot.entity.position.y - (SHAFT.floorY + 1)) < 0.6, `at the bottom: ${bot.entity.position}`);
  assert.equal(bot.health, health);
  assert.equal(inventoryCount(bot, "oak_boat"), 2);
});

test("a soul sand edge with a block beside it at the boat's height (5t part 2's n4 run: three clicks placed nothing): the aim shifted off it, on the outline's top, the boat placed, 20 down", async (t) => {
  const top = await buildShaft(arena, 20, "netherrack");
  await fillNether(arena, { x: SHAFT.ledgeX - 1, y: top - 1, z: SHAFT.z0 + 1 }, { x: SHAFT.ledgeX, y: top - 1, z: SHAFT.z1 - 1 }, "minecraft:soul_sand");
  // A block beside the nearest edge block at the boat's height, on its south side: the boat goes in shifted north.
  await fillNether(arena, { x: SHAFT.ledgeX, y: top, z: SHAFT.z + 1 }, { x: SHAFT.ledgeX, y: top, z: SHAFT.z + 1 }, "minecraft:netherrack");
  await kit();
  const bot = arena.bot;
  await eventually(() => bot.entity.onGround, "standing", 5000);
  const cursor = boatDownEvents(bot).length;
  const health = bot.health;
  const said = await outcome(boatDown(arena.body.context(), { toward: FLOOR }));
  const events = boatDownEvents(bot).slice(cursor);
  t.diagnostic(`${said} | ${events.join(" | ")}`);
  assert.match(said, /^ok /);
  assert.ok(!events.some((e) => /placed no boat/.test(e)), "placed at the first click");
  assert.ok(events.some((e) => new RegExp(`going east off \\(${SHAFT.ledgeX}, ${top - 1}, ${SHAFT.z}\\)`).test(e)), "off the edge with the block beside it");
  assert.ok(Math.abs(bot.entity.position.y - (SHAFT.floorY + 1)) < 0.6, `at the bottom: ${bot.entity.position}`);
  assert.equal(bot.health, health);
  assert.equal(inventoryCount(bot, "oak_boat"), 2);
});

test("over lava: refused with the lava named, no boat placed, the bot still on the ledge", async (t) => {
  const top = await buildShaft(arena, 20, "lava");
  await kit();
  const bot = arena.bot;
  const said = await outcome(boatDown(arena.body.context(), { toward: FLOOR }));
  t.diagnostic(said);
  assert.match(said, /^failed: .*lava/);
  assert.equal(inventoryCount(bot, "oak_boat"), 2, "no boat used");
  assert.ok(Math.abs(bot.entity.position.y - top) < 0.1, `still on the ledge: y ${bot.entity.position.y}`);
  assert.equal(Object.values(bot.entities).filter((e) => /_boat$/.test(e.name ?? "")).length, 0, "no boat in the world");
});

test("fire beside where it would land: refused", async (t) => {
  const top = await buildShaft(arena, 20, "netherrack");
  await kit();
  const bot = arena.bot;
  const edge = shaftEdge(top);
  const plan = planRide({ x: edge.aim.x, y: edge.aim.y, z: edge.aim.z, yaw: edge.yaw }, boatWorldOf(botView(bot, false)), { maxTicks: 600 });
  const rest = plan.landing!;
  // Fire a cell past the boat's far side, the length of the floor (on netherrack it burns on).
  const x = Math.floor(rest.x + 0.6875) + 1;
  await fillNether(arena, { x, y: SHAFT.floorY + 1, z: SHAFT.z0 + 1 }, { x, y: SHAFT.floorY + 1, z: SHAFT.z1 - 1 }, "minecraft:fire");
  await sleep(500);
  const said = await outcome(boatDown(arena.body.context(), { toward: FLOOR }));
  t.diagnostic(said);
  assert.match(said, /^failed: .*fire/);
  assert.equal(inventoryCount(bot, "oak_boat"), 2);
});

test("the vanilla profile, 20 down: it walks to the edge, leans out to look down, sees the bottom and goes", async (t) => {
  await buildShaft(arena, 20, "netherrack");
  await kit();
  const bot = arena.bot;
  setPerception(bot, VANILLA);
  const cursor = boatDownEvents(bot).length;
  const said = await outcome(boatDown(arena.body.context(), { toward: FLOOR }));
  const events = boatDownEvents(bot).slice(cursor);
  t.diagnostic(`${said} | ${events.join(" | ")}`);
  assert.match(said, /^ok /);
  assert.ok(events.some((e) => /looked down/.test(e)), "it leaned out to look");
  assert.ok(Math.abs(bot.entity.position.y - (SHAFT.floorY + 1)) < 0.6, `at the bottom: y ${bot.entity.position.y.toFixed(2)}`);
  assert.equal(inventoryCount(bot, "oak_boat"), 2);
});

test("the vanilla profile, 85 down (beyond the Nether's 80 blocks of sight): refused, the bottom out of sight", async (t) => {
  const top = await buildShaft(arena, 85, "netherrack");
  await kit();
  const bot = arena.bot;
  setPerception(bot, VANILLA);
  const said = await outcome(boatDown(arena.body.context(), { toward: FLOOR }));
  t.diagnostic(said);
  assert.match(said, /^failed: .*(not in sight|out of sight)/);
  assert.equal(inventoryCount(bot, "oak_boat"), 2, "no boat used");
  assert.ok(Math.abs(bot.entity.position.y - top) < 0.6, `still up on the ledge: y ${bot.entity.position.y}`);
});

test("no drop near (the floor of the shaft): not_found; no boat: missing_item", async () => {
  await buildShaft(arena, 20, "netherrack");
  const bot = arena.bot;
  assert.match(await outcome(boatDown(arena.body.context(), { toward: FLOOR })), /^missing_item: /);
  await kit();
  await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${SHAFT.x1 - 4 + 0.5} ${SHAFT.floorY + 1} ${SHAFT.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.y - (SHAFT.floorY + 1)) < 0.1 && bot.entity.onGround, "on the floor", 10000);
  await sleep(300);
  assert.match(await outcome(boatDown(arena.body.context(), { toward: FLOOR, maxDistance: 4 })), /^not_found: /);
});
