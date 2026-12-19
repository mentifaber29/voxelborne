// Integration test for the harness's start routines against the real test server.
// Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { blockAt, findBlocks, nearbyEntities } from "../body/observe";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "./config";
import { connectBot, disconnect } from "./runner";
import { evaluate } from "../core/conditions";
import { snapshotFromBot } from "../core/worldState";
import { Body } from "../body/body";
import { eyePosition, goTo } from "../body/nav";
import { dragonHead, highestSafeFeet } from "../body/dragon";
import { attack } from "../body/combat";
import { shoot } from "../body/archery";
import { ActionError } from "../body/errors";
import { ISLAND_TOP, ISLAND_Y0, referenceEndStone } from "./endIsland";
import { readGameFacts } from "./gameFacts";
import { NETHER_FOREIGN_BLOCKS, anchorNear, fortressScrubBox, parseLocate, prepareBot, scrubForeignBlocks, type Box } from "./setup";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The game's sitting phases of the dragon: flaming, scanning, attacking. */
const SITTING = new Set([5, 6, 7]);
async function dragonPhase(): Promise<number> {
  return Number((await rcon.send("execute in minecraft:the_end run data get entity @e[type=minecraft:ender_dragon,limit=1] DragonPhase")).replace(/^.*entity data: /, ""));
}

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "SetupTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  // Leave the bot in the overworld, so the next test run does not join in the Nether.
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

test("the Nether start puts the bot near a fortress, below the roof, on safe ground, and a death keeps it there", async () => {
  // A random spot, as in a real run: a fixed one wears out, every start there has met the same fortress and its mobs.
  const start = await prepareBot(bot, rcon, { nether: { nearStructure: "minecraft:fortress", range: 48 } }, undefined, trace);
  assert.equal(normalizeDimension(bot.game.dimension), "the_nether");
  assert.ok(start.y < 120, `below the bedrock roof: y ${start.y}`);
  assert.ok(bot.entity.onGround, "on the ground");
  const floor = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0));
  assert.ok(floor && floor.boundingBox === "block" && floor.name !== "magma_block", `solid floor: ${floor?.name}`);
  assert.notEqual(bot.blockAt(bot.entity.position.floored())?.name, "lava");
  const bricks = findBlocks(bot, "nether_bricks", { maxDistance: 96, count: 1 });
  assert.ok(bricks.length === 1, "fortress blocks within 96 blocks");
  assert.equal(findBlocks(bot, "spawner", { maxDistance: 24, count: 1 }).length, 0, "no spawner within 24 blocks of the start");
  // The setup checked 24 blocks once the mobs around had arrived; one may walk in during the
  // seconds after the check, but not from beyond 24 to within 8.
  assert.equal(nearbyEntities(bot, { kind: "hostile", maxDistance: 8 }).length, 0, "no hostile mob within 8 blocks of the start");

  // A charged respawn anchor holds the spawn point: a death respawns in the Nether, beside the start.
  assert.ok(findBlocks(bot, "respawn_anchor", { maxDistance: 3, count: 1 }).length === 1, "a respawn anchor beside the start");
  await rcon.send(`kill ${bot.username}`);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && !(bot.health > 0 && Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z) < 4)) await sleep(200);
  assert.equal(normalizeDimension(bot.game.dimension), "the_nether", "respawned in the Nether");
  assert.ok(Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z) < 4, `respawned at the start: ${bot.entity.position} vs ${JSON.stringify(start)}`);

  // The next run joins in the Nether, where this one ended, and its overworld start brings the bot back.
  await disconnect(bot);
  bot = await connectBot({ ...loadEvalConfig(), botUsername: "SetupTestBot" });
  bot.on("error", () => undefined);
  assert.equal(normalizeDimension(bot.game.dimension), "the_nether", "joins where it left");
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace);
  assert.equal(normalizeDimension(bot.game.dimension), "overworld");
});

test("a fortress start clears what earlier runs left round it: a cobblestone tower and an old respawn anchor go; netherrack and the fortress stay (5l)", async () => {
  const events: Array<{ type: string; data?: Record<string, unknown> }> = [];
  const record = (type: string, data?: Record<string, unknown>): void => void events.push({ type, data });
  const origin = { x: 81000, z: 112000 };
  await prepareBot(bot, rcon, { nether: { nearStructure: "minecraft:fortress", range: 48 } }, origin, record);
  const fortress = events.find((e) => e.type === "nether_structure")?.data as { x: number; z: number };
  const first = events.find((e) => e.type === "nether_scrub")?.data as { box: Box; removed: Record<string, number> } | undefined;
  assert.ok(first && first.box.x1 - first.box.x0 === 95, `the start's scrub traced: ${JSON.stringify(first)}`);
  assert.ok(events.some((e) => e.type === "nether_scrub_start"), "and round the start");
  // An earlier run's leftovers by the fortress: a cobblestone tower and an anchor beside it; then the
  // scrub as the next start does it (its own start is left out: a fixed origin's fortress can have
  // piglins round every spot, and the start is not what this tests).
  const inNether = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_nether run ${c}`);
  const tower = { x: fortress.x + 20, z: fortress.z - 20 };
  await inNether(`forceload add ${tower.x} ${tower.z}`);
  for (let i = 0; i < 50 && !/^Successfully filled/.test(await inNether(`fill ${tower.x} 90 ${tower.z} ${tower.x} 94 ${tower.z} minecraft:cobblestone`)); i++) await sleep(200);
  await inNether(`setblock ${tower.x + 1} 90 ${tower.z} minecraft:respawn_anchor`);
  await inNether(`setblock ${tower.x + 2} 90 ${tower.z} minecraft:netherrack`);
  const removed = await scrubForeignBlocks((c) => rcon.send(c), fortressScrubBox(fortress), NETHER_FOREIGN_BLOCKS);
  console.log(`SCRUB first start ${JSON.stringify(first.removed)}; again ${JSON.stringify(removed)}`);
  assert.ok((removed.cobblestone ?? 0) >= 5 && (removed.respawn_anchor ?? 0) >= 1, JSON.stringify(removed));
  // The scrub's forceload remove took the tower's chunk off too: loaded again to look.
  await inNether(`forceload add ${tower.x} ${tower.z}`);
  const is = async (x: number, y: number, z: number, block: string): Promise<boolean> => {
    for (let i = 0; i < 50; i++) {
      const out = await inNether(`execute if block ${x} ${y} ${z} minecraft:${block}`);
      if (!/not loaded/i.test(out)) return /^Test passed/.test(out);
      await sleep(200);
    }
    throw new Error(`(${x}, ${y}, ${z}) not loaded`);
  };
  for (let y = 90; y <= 94; y++) assert.ok(!(await is(tower.x, y, tower.z, "cobblestone")), `the tower's cobblestone at ${y} gone`);
  assert.ok(!(await is(tower.x + 1, 90, tower.z, "respawn_anchor")), "the old anchor gone");
  assert.ok(await is(tower.x + 2, 90, tower.z, "netherrack"), "netherrack stays");
  assert.ok(findBlocks(bot, "nether_bricks", { maxDistance: 96, count: 1 }).length === 1, "the fortress stays");
  await inNether(`forceload remove ${tower.x} ${tower.z}`);
});

test("the warped forest start is in the Nether among warped trees", async () => {
  await prepareBot(bot, rcon, { nether: { biome: "minecraft:warped_forest", range: 32 } }, undefined, trace);
  assert.equal(normalizeDimension(bot.game.dimension), "the_nether");
  assert.ok(findBlocks(bot, "warped_*", { maxDistance: 24, count: 1 }).length === 1, "warped nylium or stems around");
  assert.ok(bot.entity.onGround, "on the ground");
});

test("the stronghold start lies a few hundred blocks from the nearest stronghold", async () => {
  const start = await prepareBot(bot, rcon, { strongholdDistance: [250, 400] }, { x: 2048, z: 2048 }, trace);
  assert.equal(normalizeDimension(bot.game.dimension), "overworld");
  const located = parseLocate(await rcon.send(`execute in minecraft:overworld positioned ${start.x} ${start.y} ${start.z} run locate structure minecraft:stronghold`));
  assert.ok(located);
  const distance = Math.hypot(located.x - start.x, located.z - start.z);
  // 250 to 400 from the stronghold, plus what spreadplayers moves to find dry ground.
  assert.ok(distance > 120 && distance < 560, `start ${Math.round(distance)} blocks from the stronghold`);
  assert.equal(findBlocks(bot, "end_portal_frame", { maxDistance: 64, count: 1 }).length, 0, "the portal room is not in sight from the start");
});

test("the portal room start stands on its floor beside the frames, and the End start goes back to the overworld", async () => {
  await prepareBot(bot, rcon, { portalRoom: true }, { x: 2048, z: 2048 }, trace);
  assert.equal(normalizeDimension(bot.game.dimension), "overworld");
  const frames = findBlocks(bot, "end_portal_frame", { maxDistance: 12, count: 12 });
  assert.ok(frames.length >= 8, `${frames.length} frames within 12 blocks`);
  await sleep(500);
  assert.ok(frames.every((f) => blockAt(bot, f.position)?.properties?.eye === false), "every frame starts empty");
  assert.equal(findBlocks(bot, "end_portal", { maxDistance: 12, count: 1 }).length, 0, "no portal left from an earlier run");
  const feet = bot.entity.position.floored();
  assert.ok(bot.blockAt(feet.offset(0, -1, 0))?.boundingBox === "block", "a floor under the feet");
  assert.notEqual(bot.blockAt(feet)?.name, "lava");

  // A run that ended in the End: the next start brings the bot back.
  // The arrival platform is only built when someone comes through a portal; build it for a teleport.
  await rcon.send("execute in minecraft:the_end run forceload add 96 -4 104 4");
  for (let i = 0; i < 50 && !/^Successfully filled|^No blocks/.test(await rcon.send("execute in minecraft:the_end run fill 98 48 -2 102 48 2 minecraft:obsidian")); i++) await sleep(200);
  await rcon.send("execute in minecraft:the_end run fill 98 49 -2 102 51 2 minecraft:air");
  const moved = new Promise<void>((resolve) => bot.once("forcedMove", () => resolve()));
  await rcon.send(`execute in minecraft:the_end run tp ${bot.username} 100.5 49 0.5`);
  await moved;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && normalizeDimension(bot.game.dimension) !== "the_end") await sleep(200);
  assert.equal(normalizeDimension(bot.game.dimension), "the_end");
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace);
  await rcon.send("execute in minecraft:the_end run forceload remove 96 -4 104 4");
  assert.equal(normalizeDimension(bot.game.dimension), "overworld");
});

test("Nether starts succeed in practice: ten random fortress starts and ten random warped forest starts", async () => {
  const count = Number(process.env.NETHER_START_LOOP ?? 10);
  const failures: string[] = [];
  for (const nether of [{ nearStructure: "minecraft:fortress", range: 48 }, { biome: "minecraft:warped_forest", range: 32 }]) {
    for (let i = 0; i < count; i++) {
      try {
        await prepareBot(bot, rcon, { nether }, undefined, trace);
        assert.equal(normalizeDimension(bot.game.dimension), "the_nether");
        // Every cell within 4 (6u): findBlocks missed one anchor in twenty, across a chunk's corner
        // from the feet (setup.ts, anchorNear); what the server says when there is still none.
        if (!anchorNear(bot, 4)) {
          const respawn = await rcon.send(`data get entity ${bot.username} respawn`);
          const pos = /pos: \[I; (-?\d+), (-?\d+), (-?\d+)\]/.exec(respawn);
          const there = pos ? await rcon.send(`execute in minecraft:the_nether if block ${pos[1]} ${pos[2]} ${pos[3]} minecraft:respawn_anchor`) : "no spawn point read";
          const client = pos ? blockAt(bot, { x: Number(pos[1]), y: Number(pos[2]), z: Number(pos[3]) })?.name : undefined;
          assert.fail(`a respawn anchor beside the start ${bot.entity.position.floored()}: the server's spawn point ${respawn.replace(/^.*?has the following entity data: /, "")}; an anchor there: ${there}; the client there: ${client}`);
        }
      } catch (error) {
        failures.push(`${JSON.stringify(nether)} #${i}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("a start right after a death ends at the new spot, not back at the old spawn point by a late respawn", async () => {
  const first = await prepareBot(bot, rcon, { nether: { nearStructure: "minecraft:fortress", range: 48 } }, undefined, trace);
  await rcon.send(`kill ${bot.username}`);
  // No waiting for the respawn: the next start begins while it is still due.
  const second = await prepareBot(bot, rcon, { nether: { nearStructure: "minecraft:fortress", range: 48 } }, undefined, trace);
  await sleep(3000);
  const p = bot.entity.position;
  assert.ok(Math.hypot(p.x - first.x, p.z - first.z) > 100 || Math.hypot(second.x - first.x, second.z - first.z) < 100, `back at the first start ${JSON.stringify(first)}: now ${p.floored()}`);
  assert.ok(Math.hypot(p.x - second.x, p.z - second.z) < 8, `at the second start ${JSON.stringify(second)}: now ${p.floored()}`);
});

const crystalsInEnd = async (): Promise<number> => (await readGameFacts((c) => rcon.send(c), bot.username, { endCrystals: true, advancements: [] })).endCrystals ?? -1;

test("the End start resets the End: a fresh dragon and 10 crystals, the bot on the arrival platform, the count read from the game", async () => {
  // An advancement from before must not carry over into the run.
  await rcon.send(`advancement grant ${bot.username} only minecraft:end/kill_dragon`);
  const started = Date.now();
  const start = await prepareBot(bot, rcon, { end: {} }, undefined, trace);
  const seconds = (Date.now() - started) / 1000;
  assert.equal(normalizeDimension(bot.game.dimension), "the_end");
  assert.ok(Math.hypot(start.x - 100, start.z - 0) < 2 && start.y === 49, `on the platform: ${JSON.stringify(start)}`);
  assert.equal(blockAt(bot, { x: start.x, y: start.y - 1, z: start.z })?.name, "obsidian");
  assert.match(await rcon.send("execute in minecraft:the_end if entity @e[type=minecraft:ender_dragon]"), /Count: 1$/);
  assert.equal(await crystalsInEnd(), 10);
  const facts = await readGameFacts((c) => rcon.send(c), bot.username, { endCrystals: true, advancements: ["minecraft:end/kill_dragon"] });
  assert.equal(facts.advancements?.["minecraft:end/kill_dragon"], false, "revoked by the start");
  assert.ok(seconds < 120, `the reset took ${seconds.toFixed(0)} s`);
  // Three fewer, as the game sees it.
  await rcon.send("execute in minecraft:the_end run kill @e[type=minecraft:end_crystal,limit=3,sort=nearest,x=0,y=64,z=0]");
  assert.equal(await crystalsInEnd(), 7);
  // Dead, the bot respawns in the overworld: the island unloads, and the count is unknown, not 0.
  await rcon.send(`kill ${bot.username}`);
  const deadline = Date.now() + 90000;
  let left = await crystalsInEnd();
  while (left !== -1 && Date.now() < deadline) {
    await sleep(2000);
    left = await crystalsInEnd();
  }
  assert.equal(left, -1, "not known once nobody is near the island");
  const state = { ...snapshotFromBot(bot), game: { endCrystals: null } };
  assert.equal(evaluate({ type: "endCrystals", max: 0 }, state).ok, false);
});

test("the End start without crystals leaves none; a death of the bot is no dragon kill", async () => {
  const start = await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  assert.equal(normalizeDimension(bot.game.dimension), "the_end");
  assert.ok(Math.hypot(start.x - 100, start.z - 0) < 2, `on the platform: ${JSON.stringify(start)}`);
  assert.equal(await crystalsInEnd(), 0);
  assert.match(await rcon.send("execute in minecraft:the_end if entity @e[type=minecraft:ender_dragon]"), /Count: 1$/);
  await rcon.send(`kill ${bot.username}`);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && !(bot.health > 0 && normalizeDimension(bot.game.dimension) === "overworld")) await sleep(200);
  assert.equal(normalizeDimension(bot.game.dimension), "overworld", "respawned in the overworld");
  const facts = await readGameFacts((c) => rcon.send(c), bot.username, { endCrystals: false, advancements: ["minecraft:end/kill_dragon"] });
  const state = { ...snapshotFromBot(bot), game: facts };
  assert.equal(evaluate({ type: "advancement", id: "minecraft:end/kill_dragon" }, state).ok, false, "the dragon is not dead");
  assert.equal(evaluate({ type: "dimension", name: "overworld" }, state).ok, true, "while the dimension alone would say so");
});

test("the End reset leaves no blocks of an earlier run on the island: a cobblestone tower and a staircase are gone", async () => {
  await prepareBot(bot, rcon, { end: {} }, undefined, trace);
  const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
  // As a run leaves them: a tower beside a pillar, a one-wide staircase, dirt on the far side.
  await inEnd("fill 34 60 0 34 75 0 minecraft:cobblestone");
  for (let i = 0; i < 8; i++) await inEnd(`setblock ${20 - i} ${62 + i} -20 minecraft:cobblestone`);
  await inEnd("fill -40 62 30 -38 64 32 minecraft:dirt");
  const cells = [{ x: 34, y: 60, z: 0 }, { x: 34, y: 75, z: 0 }, { x: 20, y: 62, z: -20 }, { x: 13, y: 69, z: -20 }, { x: -39, y: 63, z: 31 }];
  const at = async (p: { x: number; y: number; z: number }, block: string): Promise<boolean> =>
    /^Test passed/.test(await rcon.send(`execute in minecraft:the_end run execute if block ${p.x} ${p.y} ${p.z} minecraft:${block}`));
  assert.ok(await at(cells[0], "cobblestone"), "the tower is there before the reset");
  await prepareBot(bot, rcon, { end: {} }, undefined, trace);
  // The island is checked with its chunks loaded, as the reset itself does.
  await inEnd("forceload add -48 -48 47 47");
  try {
    for (const cell of cells) {
      for (const block of ["cobblestone", "dirt"]) assert.equal(await at(cell, block), false, `${block} left at ${JSON.stringify(cell)}`);
    }
  } finally {
    await inEnd("forceload remove -48 -48 47 47");
  }
});

test("the End reset puts the island's end stone back as the game made it: a pit dug is filled, end stone placed is gone", async () => {
  const records: Array<{ type: string; data?: Record<string, unknown> }> = [];
  const keep = (type: string, data?: Record<string, unknown>): void => {
    records.push({ type, data });
  };
  await prepareBot(bot, rcon, { end: {} }, undefined, keep);
  const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
  const topAt = (x: number, z: number): number => {
    let top = -1;
    for (let y = ISLAND_Y0; y <= ISLAND_TOP; y++) if (referenceEndStone(x, y, z)) top = y;
    return top;
  };
  // As runs leave them on server 1: a pit (the breath reflex's two down, a dig into the ground),
  // an end stone tower on the ground, an end stone bridge in the air at a cage's height.
  const pit = topAt(30, 30);
  const ground = topAt(40, 40);
  await inEnd(`fill 30 ${pit - 2} 30 31 ${pit} 30 minecraft:air`);
  await inEnd(`fill 40 ${ground + 1} 40 40 ${ground + 4} 40 minecraft:end_stone`);
  await inEnd("fill -13 81 -29 -13 81 -25 minecraft:end_stone");
  const at = async (p: { x: number; y: number; z: number }, block: string): Promise<boolean> =>
    /^Test passed/.test(await inEnd(`execute if block ${p.x} ${p.y} ${p.z} minecraft:${block}`));
  assert.ok(await at({ x: 30, y: pit, z: 30 }, "air"), "the pit is there before the reset");
  records.length = 0;
  await prepareBot(bot, rcon, { end: {} }, undefined, keep);
  const restored = records.find((r) => r.type === "end_island_restored")?.data;
  assert.ok(restored, `traced: ${JSON.stringify(records.map((r) => r.type))}`);
  assert.ok(Number(restored.added) >= 6 && Number(restored.removed) >= 9, JSON.stringify(restored));
  assert.equal(restored.leftAfter, 0, JSON.stringify(restored));
  await inEnd("forceload add -48 -48 47 47");
  try {
    for (const p of [{ x: 30, y: pit, z: 30 }, { x: 31, y: pit - 2, z: 30 }]) assert.ok(await at(p, "end_stone"), `filled at ${JSON.stringify(p)}`);
    for (const p of [{ x: 40, y: ground + 1, z: 40 }, { x: 40, y: ground + 4, z: 40 }, { x: -13, y: 81, z: -27 }]) assert.ok(await at(p, "air"), `gone at ${JSON.stringify(p)}`);
  } finally {
    await inEnd("forceload remove -48 -48 47 47");
  }
  // And the start itself as before: on the platform, a dragon, ten crystals.
  assert.ok(Math.hypot(bot.entity.position.x - 100.5, bot.entity.position.z - 0.5) < 2 && Math.abs(bot.entity.position.y - 49) < 0.5, `on the platform: ${bot.entity.position}`);
  assert.equal(await crystalsInEnd(), 10);
});

test("in the End, goTo walks round the exit portal, where the dragon lands", async () => {
  // With the kit's pickaxe and blocks: by hand the dig up from the platform takes long at the island's edge.
  await prepareBot(bot, rcon, { end: {}, give: [{ item: "minecraft:diamond_pickaxe", count: 1 }, { item: "minecraft:cobblestone", count: 64 }] }, undefined, trace);
  await rcon.send(`effect give ${bot.username} minecraft:resistance 300 4 true`);
  await rcon.send(`effect give ${bot.username} minecraft:slow_falling 300 0 true`);
  const body = new Body(bot, { reflexes: false });
  const ctx = body.context();
  // On the island east of the portal, let down slowly from above (the way up from the platform is not what this is about).
  await rcon.send(`execute in minecraft:the_end run tp ${bot.username} 12.5 75 0.5`);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && !(bot.entity.onGround && bot.entity.position.y < 70)) await sleep(200);
  await goTo(ctx, { x: 9, z: 0 }, { range: 1 });
  let closest = Number.POSITIVE_INFINITY;
  const watch = setInterval(() => {
    closest = Math.min(closest, Math.hypot(bot.entity.position.x, bot.entity.position.z));
  }, 100);
  try {
    // Straight across would cross the portal's bowl.
    await goTo(ctx, { x: -9, z: 0 }, { range: 1 });
  } finally {
    clearInterval(watch);
    await rcon.send(`effect clear ${bot.username}`);
  }
  assert.ok(Math.hypot(bot.entity.position.x + 9, bot.entity.position.z) < 3, `arrived: ${bot.entity.position}`);
  assert.ok(closest > 5, `kept off the portal: came within ${closest.toFixed(1)} of its middle`);
});

test("the dragon sitting on the exit portal: shoot refuses it, attack hits its head (6 a hit, not 2.5)", async () => {
  await prepareBot(bot, rcon, { end: { crystals: false }, give: [{ item: "minecraft:iron_sword", count: 1 }, { item: "minecraft:bow", count: 1 }, { item: "minecraft:arrow", count: 16 }, { item: "minecraft:diamond_pickaxe", count: 1 }] }, undefined, trace);
  for (const e of ["resistance 300 4", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  const ctx = body.context();
  const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
  const health = async (): Promise<number> => Number((await inEnd("data get entity @e[type=minecraft:ender_dragon,limit=1] Health")).replace(/^.*entity data: /, "").replace(/f$/, ""));
  // Down onto the portal (landing approach), then kept sitting (scanning) while the test runs.
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
  const deadline = Date.now() + 60000;
  const dragon = (): ReturnType<typeof nearbyEntities>[number] | undefined => nearbyEntities(bot, { name: "ender_dragon", maxDistance: 300 })[0];
  // Held only once the game has it sitting (5 to 7): the client's "perched" comes true in the last
  // blocks of the descent, and held then it sat in the air (at 74.2 once), its head out of reach.
  while (Date.now() < deadline && !(dragon()?.perched && SITTING.has(await dragonPhase()))) await sleep(500);
  assert.equal(dragon()?.perched, true, `perched: ${JSON.stringify(dragon())}`);
  assert.ok(SITTING.has(await dragonPhase()), `sitting: phase ${await dragonPhase()}`);
  const hold = setInterval(() => void inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:6}").catch(() => undefined), 1500);
  const drops: number[] = [];
  let watching = true;
  const watch = (async () => {
    let last = await health();
    while (watching) {
      await sleep(300);
      const now = await health();
      if (now < last) drops.push(Math.round((last - now) * 100) / 100);
      last = now;
    }
  })();
  // Every swing, with the part it went to and how far the head estimate was, for the message below.
  const swings: string[] = [];
  const realAttack = bot.attack.bind(bot);
  bot.attack = ((target: { id: number }) => {
    const now = bot.entities[dragon()?.id ?? -1];
    swings.push(`${target.id - (now?.id ?? 0)}@${now ? eyePosition(bot).distanceTo(dragonHead(now).offset(0, 0.5, 0)).toFixed(1) : "?"}`);
    return realAttack(target as never);
  }) as typeof bot.attack;
  // Hits by the dragon itself (its head or neck; not the breath, whose hits come from the
  // cloud), with the bot's feet height. Resistance keeps it alive; the hit and its knock still come.
  const hitBack: string[] = [];
  const onDamage = (packet: { entityId: number; sourceDirectId: number }): void => {
    if (packet.entityId === bot.entity.id && packet.sourceDirectId - 1 === dragon()?.id) hitBack.push(`y ${bot.entity.position.y.toFixed(1)}`);
  };
  bot._client.on("damage_event", onDamage);
  try {
    await inEnd(`tp ${bot.username} 4.5 66 -9.5`);
    await sleep(2500);
    const d = bot.entities[dragon()!.id];
    await assert.rejects(shoot(ctx, d, { shots: 1, waitForLineMs: 500 }), (e: unknown) => e instanceof ActionError && /sits on the exit portal/.test(e.message));
    await attack(ctx, d.id, { timeoutMs: 12000, heal: false }).catch(() => undefined);
  } finally {
    bot.attack = realAttack;
    bot._client.removeListener("damage_event", onDamage);
    watching = false;
    await watch;
    clearInterval(hold);
    await rcon.send(`effect clear ${bot.username}`);
  }
  assert.ok(drops.some((x) => x >= 5.5), `a hit on the head (6): the dragon lost ${JSON.stringify(drops)}; swings (part@eye-to-head) ${swings.join(" ")}; the dragon at y ${dragon()?.position.y.toFixed(1)}; hit back by it ${hitBack.length} times (${hitBack.join(", ")})`);
});

test("a breath cloud beside the sitting dragon, walled in: the bot digs down out of it, never up into the dragon's reach", async () => {
  await prepareBot(bot, rcon, { end: { crystals: false }, give: [{ item: "minecraft:diamond_pickaxe", count: 1 }, { item: "minecraft:cobblestone", count: 16 }] }, undefined, trace);
  for (const e of ["resistance 300 4", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
  const isBlock = async (x: number, y: number, z: number, block: string): Promise<boolean> => /^Test passed/.test(await inEnd(`execute if block ${x} ${y} ${z} minecraft:${block}`));
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
  const deadline = Date.now() + 60000;
  const dragon = (): ReturnType<typeof nearbyEntities>[number] | undefined => nearbyEntities(bot, { name: "ender_dragon", maxDistance: 300 })[0];
  while (Date.now() < deadline && !(dragon()?.perched && SITTING.has(await dragonPhase()))) await sleep(500);
  assert.equal(dragon()?.perched, true, `perched: ${JSON.stringify(dragon())}`);
  assert.ok(SITTING.has(await dragonPhase()), `sitting: phase ${await dragonPhase()}`);
  const hold = setInterval(() => void inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:6}").catch(() => undefined), 1500);
  try {
    // The reach line half a block clear of a whole block (6u). On the Windows pool the dragon sat at
    // 68.8 and 68.9 (4k measured 68.9 to 69.8): at 68.8 the line is 65.0 itself, the feet came out on
    // it, and with the dragon a hair lower the body's out_of_dragon_reach reflex (dragonReach.ts:
    // floor(feet + 0.05) above the line) took the bot for in its reach and walked it up and out, to
    // feet 66.25; with the feet a block lower instead, one up was no longer in the reach, and the
    // breath reflex rightly stepped up. So the sitting dragon is lifted (or lowered) till the line
    // lies mid-block: the feet at the line's block, one up in the reach, both by half a block.
    const line = highestSafeFeet(dragon()!.position.y);
    const shift = Math.floor(line) + 0.5 - line;
    if (Math.abs(shift) > 0.25) {
      await inEnd(`execute as @e[type=minecraft:ender_dragon,limit=1] at @s run tp @s ~ ~${shift.toFixed(2)} ~`);
      const settle = Date.now() + 5000;
      while (Date.now() < settle && Math.abs(highestSafeFeet(dragon()!.position.y) - (Math.floor(line) + 0.5)) > 0.05) await sleep(100);
    }
    const dragonY = dragon()!.position.y;
    const feet = Math.floor(highestSafeFeet(dragonY));
    // A spot 6 to 9 out from the dragon, off the portal, with air from the feet up: as low as the
    // bot may stand there, its head a block under the dragon's reach; one block up is in it.
    let spot: { x: number; z: number } | null = null;
    const d = dragon()!.position;
    search: for (const r of [7, 6, 8, 9]) {
      for (let i = 0; i < 16; i++) {
        const x = Math.floor(d.x + Math.cos((i / 16) * 2 * Math.PI) * r);
        const z = Math.floor(d.z + Math.sin((i / 16) * 2 * Math.PI) * r);
        if (Math.hypot(x + 0.5, z + 0.5) < 5) continue;
        let free = true;
        for (let y = feet; y <= feet + 3 && free; y++) free = await isBlock(x, y, z, "air");
        if (free) {
          spot = { x, z };
          break search;
        }
      }
    }
    assert.ok(spot, `no spot with air from y ${feet} up beside the dragon at ${JSON.stringify(d)}`);
    const { x, z } = spot;
    // Ground under the feet, three deep (cobblestone where there is air), and walls all round:
    // nowhere to walk, so the reflex picks between a block up and two down.
    const endStone: number[] = [];
    for (let y = feet - 3; y < feet; y++) if (await isBlock(x, y, z, "end_stone")) endStone.push(y);
    await inEnd(`fill ${x} ${feet - 3} ${z} ${x} ${feet - 1} ${z} minecraft:cobblestone replace minecraft:air`);
    await inEnd(`fill ${x - 1} ${feet} ${z - 1} ${x + 1} ${feet + 1} ${z + 1} minecraft:cobblestone replace minecraft:air`);
    await inEnd(`fill ${x} ${feet} ${z} ${x} ${feet + 1} ${z} minecraft:air`);
    let highest = Number.NEGATIVE_INFINITY;
    const events = (cursor: number): string[] => body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "out_of_breath" ? [e.detail] : []));
    try {
      await inEnd(`tp ${bot.username} ${x + 0.5} ${feet} ${z + 0.5}`);
      const settle = Date.now() + 10000;
      while (Date.now() < settle && !(bot.entity.onGround && Math.abs(bot.entity.position.y - feet) < 0.1)) await sleep(100);
      assert.ok(Math.abs(bot.entity.position.y - feet) < 0.1, `the bot in its hole at y ${feet}: ${bot.entity.position}`);
      body.reflexes.start();
      const cursor = body.events.cursor();
      await inEnd(`summon minecraft:area_effect_cloud ${x + 0.5} ${feet} ${z + 0.5} {Radius:3.0f,Duration:600,RadiusPerTick:0.007f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
      const until = Date.now() + 15000;
      while (Date.now() < until && !events(cursor).some((e) => /out of the breath at|stayed/.test(e))) {
        highest = Math.max(highest, bot.entity.position.y);
        await sleep(50);
      }
      await sleep(1000);
      highest = Math.max(highest, bot.entity.position.y);
      // Every reflex's event in the message (6u: once on the Windows pool the feet rose to 66.25 with no
      // out_of_breath event at all, so something else lifted the bot, and the message did not say what).
      const reflexes = (): string[] => body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      assert.ok(highest <= highestSafeFeet(dragonY) + 0.01, `stepped up into the dragon's reach: feet up to y ${highest.toFixed(2)} beside a dragon at ${dragonY.toFixed(1)} (at most ${highestSafeFeet(dragonY).toFixed(2)}); reflexes: ${JSON.stringify(reflexes())}; the dragon now ${JSON.stringify(dragon()?.position)}`);
      assert.match(events(cursor).join(" | "), /out of the breath at/);
      assert.ok(bot.entity.position.y <= feet - 1.9, `dug two down: y ${bot.entity.position.y.toFixed(2)}, from ${feet}`);
    } finally {
      body.reflexes.stop();
      await inEnd("kill @e[type=minecraft:area_effect_cloud]");
      await inEnd(`fill ${x - 1} ${feet - 3} ${z - 1} ${x + 1} ${feet + 2} ${z + 1} minecraft:air replace minecraft:cobblestone`);
      for (const y of endStone) await inEnd(`setblock ${x} ${y} ${z} minecraft:end_stone`);
      await inEnd(`execute positioned ${x} ${feet} ${z} run kill @e[type=minecraft:item,distance=..8]`);
    }
  } finally {
    clearInterval(hold);
    await rcon.send(`effect clear ${bot.username}`);
  }
});
