// wood1 on the server (docs/phases/wood1.md, woodReserve.ts cutsPickaxeWood): tobycm14's run 28 at 46.85 min made two boats of its
// last 12 planks with mc.craft("acacia_boat", 2), kept 2 planks and went into the Nether with no wood. The place does not matter
// (the inventory does): the sky arena, the trace's inventory, the model's program as it wrote it, the End run, reflexes off (the
// arena's), on easy.
// The arms: line    woodReserveKnobs.wholeLog off: both boats, 2 planks stay (20f's floor).
//           fix     the second boat refused with the round's words, 7 planks stay, and stone pickaxes are made of them after it.
//           nether  the fix with the bot been in the Nether (setNetherEntered): 20f's floor again, both boats.
//           first   the fix with 8 planks and no boat: the first boat (the Nether's gate asks for one) is made, 3 planks stay.
// WOOD1_REPS the reps of each arm (default 2). Run with: npm run test:file -- src/body/wood1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setEndRun } from "./bowLock";
import { setNetherEntered } from "./netherFirstFood";
import { woodReserveKnobs } from "./woodReserve";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.WOOD1_REPS ?? 2);
/** Run 28 at 46.85 min (state: before craft("acacia_boat", 2)): the worn pieces and the off hand's shield beside it. */
const RUN28: Record<string, number> = { acacia_planks: 12, coal: 14, raw_copper: 4, stick: 1, raw_gold: 3, feather: 2, flint: 8, cooked_porkchop: 34, cooked_mutton: 6, brown_wool: 3, cooked_chicken: 3, acacia_door: 3, cooked_beef: 22, shield: 2, golden_helmet: 1, smoker: 1, leather_chestplate: 1, cobblestone: 193, stone_sword: 1, gravel: 16, flint_and_steel: 1, bucket: 1, iron_sword: 1, stone_pickaxe: 2, stone_axe: 1, crafting_table: 1, iron_pickaxe: 1, furnace: 1 };
const WORN: Array<[string, string]> = [["armor.head", "leather_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
const PROGRAM = 'await mc.craft("acacia_boat", 2);\nconst inv = mc.inventory();\nreturn { boat: inv.acacia_boat, planks: inv.acacia_planks, logs: inv.acacia_log, oak: inv.oak_log };';

let arena: Arena;
function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function kit(inventory: Record<string, number>): Promise<void> {
  await arena.reset();
  for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  for (const [name, n] of Object.entries(inventory)) if (n > 0) await arena.cmd(`give {bot} minecraft:${name} ${n}`);
  await eventually(() => Object.entries(inventory).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
  await sleep(600);
}

before(async () => {
  arena = await openArena("Wood1Bot");
  await arena.cmd("difficulty easy");
  setEndRun(arena.bot, true);
});

after(async () => {
  woodReserveKnobs.wholeLog = true;
  if (arena) {
    setNetherEntered(arena.bot, false);
    setEndRun(arena.bot, false);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function boats(arm: string, rep: number, inventory: Record<string, number>, program = PROGRAM): Promise<{ status: string; error: string; boats: number; planks: number }> {
  await kit(inventory);
  const out = await arena.body.runProgram(program, { timeoutMs: 60000 });
  await sleep(600);
  const have = carried();
  const d = { status: out.status, error: out.error ? `${out.error.code}: ${out.error.message}` : "", boats: have.acacia_boat ?? 0, planks: have.acacia_planks ?? 0 };
  console.log(`MEASURE [wood1] ${arm} ${rep} ${JSON.stringify(d)}`);
  return d;
}

test("wood1 line: run 28's two boats of its last 12 planks, 2 stay", { timeout: 300000 }, async () => {
  woodReserveKnobs.wholeLog = false;
  try {
    for (let rep = 1; rep <= REPS; rep++) {
      const d = await boats("line", rep, RUN28);
      assert.deepEqual([d.status, d.boats, d.planks], ["ok", 2, 2], d.error);
    }
  } finally {
    woodReserveKnobs.wholeLog = true;
  }
});

test("wood1 fix: the second boat refused, 7 planks stay, and they make three stone pickaxes", { timeout: 300000 }, async () => {
  for (let rep = 1; rep <= REPS; rep++) {
    const d = await boats("fix", rep, RUN28);
    assert.deepEqual([d.status, d.boats, d.planks], ["error", 1, 7], d.error);
    assert.match(d.error, /^missing_ingredients: crafted 1 of 2 acacia_boat, then stopped: the last 4 planks' worth of wood \(a stick counts half\) is kept for the sticks of new pickaxes in the Nether: go on without this craft/);
    const more = await arena.body.runProgram('await mc.craft("stick", 8);\nreturn await mc.craft("stone_pickaxe", 3);', { timeoutMs: 60000 });
    assert.equal(more.status, "ok", JSON.stringify(more.error));
    await eventually(() => (carried().stone_pickaxe ?? 0) === 5, "three pickaxes more", 5000);
  }
});

test("wood1 nether: once the bot was in the Nether 20f's floor holds as before", { timeout: 300000 }, async () => {
  setNetherEntered(arena.bot, true);
  try {
    const d = await boats("nether", 1, RUN28);
    assert.deepEqual([d.status, d.boats, d.planks], ["ok", 2, 2], d.error);
  } finally {
    setNetherEntered(arena.bot, false);
  }
});

test("wood1 first: 8 planks and no boat: the one the Nether's gate asks for is made", { timeout: 300000 }, async () => {
  for (let rep = 1; rep <= REPS; rep++) {
    const d = await boats("first", rep, { ...RUN28, acacia_planks: 8, stick: 0 }, PROGRAM.replace('"acacia_boat", 2', '"acacia_boat", 1'));
    assert.deepEqual([d.status, d.boats, d.planks], ["ok", 1, 3], d.error);
  }
});
