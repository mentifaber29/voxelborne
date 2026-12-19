// Server tests of round 6t's window fix (windows.ts). z1j's s6b run (fc68548): after a death in lava every
// craft("spruce_planks") timed out ("did not finish within 17 s") for the rest of the run, the arming
// reflex's four tries among them, with 6 spruce logs carried. The cause, measured here before the fix: a
// crafting table's screen open at the death stays mineflayer's `currentWindow` after the respawn, and the
// clicks of the 2x2 craft go to it (the craft: 16.6 s, then the timeout). The screen had been opened by a
// block placed against the table without sneaking.
// Run with: npx tsx tools/coordinator/lockrun.ts <1|2> 6t -- npx tsx --test --test-concurrency=1 src/body/respawnCraft.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { craft } from "./crafting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context();
const v = (p: { x: number; y: number; z: number }): Vec3 => new Vec3(p.x, p.y, p.z);

function state(): Record<string, unknown> {
  const bot = arena.bot;
  return {
    currentWindow: bot.currentWindow ? { id: bot.currentWindow.id, type: bot.currentWindow.type } : null,
    cursor: bot.inventory.selectedItem?.name ?? null,
    grid: [0, 1, 2, 3, 4].map((s) => bot.inventory.slots[s]?.name ?? null)
  };
}

async function dieAndRespawn(): Promise<void> {
  const died = new Promise<void>((resolve) => arena.bot.once("death", () => resolve()));
  const respawned = new Promise<void>((resolve) => arena.bot.once("respawn", () => resolve()));
  await arena.cmd("kill {bot}");
  await died;
  await respawned;
  await eventually(() => arena.bot.health > 0, "alive again", 8000);
  await sleep(1500);
}

async function planks(t: { diagnostic(s: string): void }, give = true): Promise<number> {
  if (give) await h.give("spruce_log", 2);
  const t0 = Date.now();
  try {
    const r = await craft(ctx(), "spruce_planks", 4);
    t.diagnostic(`crafted ${JSON.stringify(r)} in ${Date.now() - t0} ms`);
  } catch (error) {
    t.diagnostic(`craft failed after ${Date.now() - t0} ms: ${String(error)}; ${JSON.stringify(state())}`);
    throw error;
  }
  return Date.now() - t0;
}

async function openTable(): Promise<void> {
  const table = arena.bot.blockAt(v(arena.at(2, 0, 0)));
  assert.equal(table?.name, "crafting_table");
  await arena.bot.lookAt(table!.position.offset(0.5, 0.5, 0.5), true);
  const opened = new Promise<void>((resolve) => arena.bot.once("windowOpen", () => resolve()));
  await arena.bot.activateBlock(table!);
  await opened;
}

before(async () => {
  arena = await openArena("CraftDeathBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

describe("a craft after a death (6t)", () => {
  test("after a plain death: planks from a log", async (t) => {
    await dieAndRespawn();
    const ms = await planks(t);
    assert.ok(ms < 5000, `${ms} ms`);
  });

  test("a death with a crafting table's screen open: no window after the respawn, planks in the 2x2 grid", async (t) => {
    await h.setBlock(arena.at(2, 0, 0), "crafting_table");
    await openTable();
    t.diagnostic(`screen open: ${JSON.stringify(state())}`);
    assert.ok(arena.bot.currentWindow, "the table's screen is open");
    await dieAndRespawn();
    t.diagnostic(`after the respawn: ${JSON.stringify(state())}`);
    assert.equal(arena.bot.currentWindow, null, "the screen is forgotten at the death");
    await h.run(`setblock ${arena.at(2, 0, 0).x} ${arena.at(2, 0, 0).y} ${arena.at(2, 0, 0).z} minecraft:air`);
    const ms = await planks(t);
    assert.ok(ms < 5000, `${ms} ms`);
  });

  test("a 2x2 craft with a table's screen open: the screen closed first, the planks made", async (t) => {
    await h.setBlock(arena.at(2, 0, 0), "crafting_table");
    // Given before the screen opens: with a screen open the client puts what comes into that window's slots.
    await h.give("spruce_log", 2);
    await openTable();
    assert.ok(arena.bot.currentWindow, "the table's screen is open");
    // Planks are a 2x2 recipe: crafted in the inventory's grid, the table's screen closed first.
    const ms = await planks(t, false);
    assert.equal(arena.bot.currentWindow, null);
    assert.ok(ms < 5000, `${ms} ms`);
  });

  test("a block placed against a crafting table by bot.placeBlock (the pathfinder's, a cast's) is placed, no screen opens", async (t) => {
    await h.setBlock(arena.at(2, 0, 0), "crafting_table");
    await h.give("cobblestone", 4);
    const table = arena.bot.blockAt(v(arena.at(2, 0, 0)))!;
    await arena.bot.equip(arena.bot.registry.itemsByName.cobblestone.id, "hand");
    let opened = false;
    const onOpen = (): void => {
      opened = true;
    };
    arena.bot.on("windowOpen", onOpen);
    try {
      await arena.bot.placeBlock(table, new Vec3(0, 1, 0)).catch((e: unknown) => t.diagnostic(`placeBlock: ${String(e)}`));
      await sleep(600);
    } finally {
      arena.bot.removeListener("windowOpen", onOpen);
    }
    t.diagnostic(`on the table: ${h.nameAt(arena.at(2, 1, 0))}; ${JSON.stringify(state())}; sneak ${arena.bot.getControlState("sneak")}`);
    assert.equal(opened, false, "no screen opened");
    assert.equal(arena.bot.currentWindow, null);
    assert.equal(h.nameAt(arena.at(2, 1, 0)), "cobblestone");
    assert.equal(arena.bot.getControlState("sneak"), false, "the sneak let go");
  });
});
