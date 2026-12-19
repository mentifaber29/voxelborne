// Server test: what the second ladder reads from the game (a chest's contents, the light in the
// mine) and the mine and chest its setup builds. Needs the server. Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { openArena, type Arena } from "../body/testing/arena";
import { chestKey, evaluate, litKey } from "../core/conditions";
import type { Vec3Like, WorldState } from "../core/worldState";
import { readChestCount, readGameFacts, readLight } from "./gameFacts";
import { resolveSuccess } from "./scenario";
import { findScenario } from "./scenarios";

let arena: Arena;
const send = (command: string): Promise<string> => arena.cmd(command);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

before(async () => {
  arena = await openArena("LadderTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const at = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;

test("a chest's contents are read from the server, both halves of a double chest counted", async () => {
  await arena.reset();
  const a = arena.at(3, 0, 0);
  const b = arena.at(4, 0, 0);
  await arena.cmd(`setblock ${at(a)} minecraft:chest[facing=north]`);
  assert.equal(await readChestCount(send, a, "iron_ingot"), 0, "an empty chest");
  await arena.cmd(`item replace block ${at(a)} container.0 with minecraft:iron_ingot 5`);
  await arena.cmd(`item replace block ${at(a)} container.3 with minecraft:iron_ingot 2`);
  assert.equal(await readChestCount(send, a, "iron_ingot"), 7);
  assert.equal(await readChestCount(send, a, "minecraft:iron_ingot"), 7);
  // A second chest east of it, as the left half facing north: the game joins the two (its own shape update).
  await arena.cmd(`setblock ${at(b)} minecraft:chest[facing=north,type=right]`);
  await sleep(200);
  const joined = await arena.cmd(`execute if block ${at(a)} minecraft:chest[facing=north,type=left]`);
  assert.match(joined, /^Test passed/, "the first chest became the left half");
  await arena.cmd(`item replace block ${at(b)} container.0 with minecraft:iron_ingot 3`);
  assert.equal(await readChestCount(send, a, "iron_ingot"), 10, "from the left half");
  assert.equal(await readChestCount(send, b, "iron_ingot"), 10, "from the right half");
  assert.equal(await readChestCount(send, arena.at(6, 0, 0), "iron_ingot"), null, "air is no container");
  const facts = await readGameFacts(send, arena.bot.username, { endCrystals: false, advancements: [], chests: [{ pos: a, item: "iron_ingot" }] });
  const world: WorldState = { position: a, dimension: "overworld", health: 20, food: 20, inventory: {}, blockAt: () => null, game: facts };
  assert.equal(facts.chestItems?.[chestKey(a, "iron_ingot")], 10);
  assert.equal(evaluate({ type: "chestItems", pos: a, item: "iron_ingot", min: 8 }, world).ok, true);
});

/** w3's mine, built by the scenario's own commands at a fixed spot in the sky instead of at the bot. */
const MINE_ORIGIN: Vec3Like = { x: 8600, y: 150, z: 8200 };

test("w3's mine is dark on its tunnel floor until torches light it, as the server counts light", async () => {
  const w3 = findScenario("w3-light-the-mine");
  assert.ok(w3);
  const success = resolveSuccess(w3, { botUsername: "x", origin: MINE_ORIGIN });
  assert.equal(success.type, "lit");
  if (success.type !== "lit") return;
  const box = { lo: { x: MINE_ORIGIN.x, y: MINE_ORIGIN.y - 12, z: MINE_ORIGIN.z - 2 }, hi: { x: MINE_ORIGIN.x + 56, y: MINE_ORIGIN.y + 2, z: MINE_ORIGIN.z + 2 } };
  const clear = (): Promise<string> => arena.cmd(`execute in minecraft:overworld run fill ${at(box.lo)} ${at(box.hi)} minecraft:air`);
  await arena.cmd(`execute in minecraft:overworld run forceload add ${box.lo.x} ${box.lo.z} ${box.hi.x} ${box.hi.z}`);
  try {
    await clear();
    // Ground for the entrance to cut into, as a plains start has: a slab of stone one below the start.
    await arena.cmd(`execute in minecraft:overworld run fill ${MINE_ORIGIN.x} ${MINE_ORIGIN.y - 1} ${MINE_ORIGIN.z - 2} ${MINE_ORIGIN.x + 14} ${MINE_ORIGIN.y - 1} ${MINE_ORIGIN.z + 2} minecraft:stone`);
    for (const command of w3.setup?.commands ?? []) {
      const out = await arena.cmd(command.replace("execute at {bot} run", `execute in minecraft:overworld positioned ${at(MINE_ORIGIN)} run`));
      assert.match(out, /^Successfully filled|^No blocks were filled/, command);
    }
    const cells = success.cells;
    for (const cell of cells) {
      assert.match(await arena.cmd(`execute in minecraft:overworld if block ${at(cell)} minecraft:air`), /^Test passed/, `tunnel cell ${at(cell)} is air`);
      assert.match(await arena.cmd(`execute in minecraft:overworld if block ${cell.x} ${cell.y - 1} ${cell.z} minecraft:stone`), /^Test passed/, "on a stone floor");
    }
    const dark = await readLight(send, cells, 1);
    assert.ok(dark && dark.lit < 10, `few cells lit by daylight through the staircase, got ${JSON.stringify(dark)}`);
    // Torches every 13 cells light the whole floor at 1 or more (14 at a torch, one less per block).
    for (const i of [6, 19, 32]) await arena.cmd(`execute in minecraft:overworld run setblock ${at(cells[i])} minecraft:torch`);
    await sleep(500);
    const lit = await readLight(send, cells, 1);
    assert.deepEqual(lit, { lit: 40, total: 40 });
    const facts = await readGameFacts(send, arena.bot.username, { endCrystals: false, advancements: [], lit: [{ cells, min: 1 }] });
    assert.deepEqual(facts.lit?.[litKey(cells, 1)], { lit: 40, total: 40 });
    assert.equal(evaluate(success, { position: MINE_ORIGIN, dimension: "overworld", health: 20, food: 20, inventory: {}, blockAt: () => null, game: facts }).ok, true);
  } finally {
    await clear();
    await arena.cmd(`execute in minecraft:overworld run forceload remove ${box.lo.x} ${box.lo.z} ${box.hi.x} ${box.hi.z}`);
  }
});

test("w2's setup puts the chest where its goal and success condition say", async () => {
  await arena.reset();
  const w2 = findScenario("w2-iron-to-chest");
  assert.ok(w2);
  for (const command of w2.setup?.commands ?? []) await arena.cmd(command.replaceAll("{bot}", arena.bot.username));
  await sleep(300);
  const success = resolveSuccess(w2, { botUsername: arena.bot.username, origin: arena.origin });
  assert.equal(success.type, "chestItems");
  if (success.type !== "chestItems") return;
  assert.deepEqual(success.pos, { x: arena.origin.x + 8, y: arena.origin.y, z: arena.origin.z + 5 });
  assert.match(await arena.cmd(`execute in minecraft:overworld if block ${at(success.pos)} minecraft:chest`), /^Test passed/);
  assert.equal(await readChestCount(send, success.pos, "iron_ingot"), 0);
});
