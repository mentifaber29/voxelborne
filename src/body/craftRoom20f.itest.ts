// Round 20f on the server (docs/phases/20f.md, craftRoom.ts, woodReserve.ts cutsPickaxeWood): z20d-s5's crafts in a full
// inventory. The run (snap-58b554ce, server 5) had 0 free slots from about 301 min on and the room's 40 requests used up by 341;
// nine crafts "kept falling short" (mineflayer threw the result on the ground, crafting.ts tried twice more): wood about 62
// planks' worth, 6 blaze rods and 3 pearls' eyes. The place does not matter (the inventory does): the sky arena, the inventory
// as the trace's state had it (36 stacks: iron armour and a golden helmet worn, a shield in the off hand), the model's program
// as it wrote it, reflexes off (the arena's).
// The cases (CRAFT20F names them, a comma list; default all; CRAFT20F_REPS the reps of each arm, default 4):
//   rods    340.2 min: craft("blaze_powder", 14); craft("ender_eye", 14) with 7 rods (the line: 7 to 4).
//   planks  340.5 min: craft("oak_planks", 4); craft("stick", 8) with 7 oak logs (the line: 7 to 4).
//   table   383.9 min: craft("arrow", 4); craft("stick", 4); craft("bow", 1) with 14 acacia planks (the line: the table for the
//           arrows thrown three times, 14 to 2).
//   sticks  385.1 min: craft("stick", 4) of the last 2 planks: their slot frees, both arms make the sticks.
//   reserve 20f's reserve (no case of its own in z20d-s5: its crafts were conversions or far over the floor): 6 oak planks and a
//           crafting table, a free slot, craft("oak_boat", 1): the line makes it (1 plank left), the fix keeps two pickaxes' wood.
// The arms: CRAFT20F_ARM "line", "fix" or "both" (default both): craftRoomKnobs.room and woodReserveKnobs.crafts off or on.
// Measured (one MEASURE line a rep): the outcome, the error, what is carried of the case's items, the items on the ground.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f craft room" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/craftRoom20f.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setEndRun } from "./bowLock";
import { craftRoomKnobs } from "./craftRoom";
import { woodReserveKnobs } from "./woodReserve";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const TAG = "[20f]";
const ONLY = (process.env.CRAFT20F ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.CRAFT20F_REPS ?? 4);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.CRAFT20F_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

const WORN: Array<[string, string]> = [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
const WORN_COUNT: Record<string, number> = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 1 };
/** z20d-s5 at 340.2 min (state: before craft("blaze_powder", 14)); 340.5 the same with 4 rods. */
const Z20D_340 = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, ender_pearl: 15, acacia_door: 3, shield: 3, stick: 2, brown_wool: 2, furnace: 1, arrow: 7, string: 1, blaze_rod: 7, iron_ingot: 1, cooked_beef: 2, acacia_log: 7, oak_log: 7, rotten_flesh: 4, feather: 27, oak_boat: 2, wheat_seeds: 2, soul_sand: 3, gold_ingot: 1, water_bucket: 1, flint: 3, gold_nugget: 8, cooked_porkchop: 16, iron_helmet: 1, netherrack: 51, cobbled_deepslate: 40, cooked_chicken: 18, blackstone: 3, cooked_mutton: 8, stone_pickaxe: 2, cobblestone: 35, iron_sword: 1 };
/** z20d-s5 at 383.85 min (state: before craft("arrow", 4)). */
const Z20D_384 = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, blaze_powder: 3, nether_bricks: 2, acacia_planks: 14, shield: 2, feather: 25, brown_wool: 2, furnace: 1, arrow: 19, string: 5, blaze_rod: 1, iron_ingot: 1, bone: 5, blackstone: 5, oak_log: 2, rotten_flesh: 4, flint: 1, stick: 1, wheat_seeds: 2, cooked_beef: 1, soul_sand: 9, gold_ingot: 1, water_bucket: 1, ender_eye: 14, gold_nugget: 8, cooked_porkchop: 16, iron_helmet: 1, warped_roots: 3, stone_pickaxe: 1, ender_pearl: 3, netherrack: 128, cooked_chicken: 1, cooked_mutton: 7, oak_boat: 1, stone_sword: 1 };

interface Case {
  name: string;
  inventory: Record<string, number>;
  worn: boolean;
  program: string;
  watch: string[];
}
const CASES: Case[] = [
  { name: "rods", inventory: Z20D_340, worn: true, program: "await mc.craft('blaze_powder',14); await mc.craft('ender_eye',14); return {inv:mc.inventory()};", watch: ["blaze_rod", "blaze_powder", "ender_pearl", "ender_eye"] },
  { name: "planks", inventory: { ...Z20D_340, blaze_rod: 4 }, worn: true, program: "await mc.craft('oak_planks',4); await mc.craft('stick',8); return {inv:mc.inventory()};", watch: ["oak_log", "oak_planks", "stick"] },
  { name: "table", inventory: Z20D_384, worn: true, program: "const a=await mc.craft('arrow',4);\nlog('Made extra arrows from the flint',a);\nconst sticks=await mc.craft('stick',4);\nlog('Made bow sticks',sticks);\nconst bow=await mc.craft('bow',1);\nlog('Crafted bow',bow);\nreturn mc.inventory();", watch: ["acacia_planks", "crafting_table", "arrow", "stick", "bow"] },
  { name: "sticks", inventory: { ...Z20D_384, acacia_planks: 2 }, worn: true, program: "const s=await mc.craft('stick',4);\nlog('Converted the last planks into sticks, freeing a slot',s);\nreturn mc.inventory();", watch: ["acacia_planks", "stick"] },
  { name: "reserve", inventory: { oak_planks: 6, crafting_table: 1, cobblestone: 20 }, worn: false, program: "const b=await mc.craft('oak_boat',1); return {b, inv:mc.inventory()};", watch: ["oak_planks", "oak_boat", "crafting_table"] }
];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);

function setArm(arm: "line" | "fix"): void {
  craftRoomKnobs.room = arm === "fix";
  woodReserveKnobs.crafts = arm === "fix";
}

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

function onTheGround(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(arena.bot.entities)) {
    if (e.name !== "item" || !arena.bot.entity || e.position.distanceTo(arena.bot.entity.position) > 12) continue;
    const it = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    if (it) out[it.name] = (out[it.name] ?? 0) + it.count;
  }
  return out;
}

before(async () => {
  arena = await openArena("CraftRoomBot20f");
  await cmd("difficulty easy");
  // 20f2 (docs/phases/20f2.md, woodReserve.ts woodReserveKnobs.endRun): the program's reserve holds in the End run only, as
  // z20d-s5 was (a run for the dragon); the room check holds in every task.
  setEndRun(arena.bot, true);
});

after(async () => {
  setArm("fix");
  if (arena) setEndRun(arena.bot, false);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The case's inventory given (the worn pieces put on), checked: 36 stacks for the trace's, none free. */
async function kit(c: Case): Promise<void> {
  await arena.reset();
  for (const [name, total] of Object.entries(c.inventory)) {
    const n = total - (c.worn ? WORN_COUNT[name] ?? 0 : 0);
    if (n > 0) await cmd(`give {bot} minecraft:${name} ${n}`);
  }
  if (c.worn) for (const [slot, item] of WORN) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(c.inventory).every(([name, total]) => (carried()[name] ?? 0) === total - (c.worn && WORN_COUNT[name] ? WORN_COUNT[name] : 0)), `the kit of ${c.name}`, 10000);
  await sleep(800);
}

const free = (): number => {
  let n = 0;
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) if (!arena.bot.inventory.slots[i]) n++;
  return n;
};

async function runCase(c: Case, arm: "line" | "fix", rep: number): Promise<Record<string, unknown>> {
  setArm(arm);
  await kit(c);
  const freeBefore = free();
  const out = await arena.body.runProgram(c.program, { timeoutMs: 90000 });
  await sleep(1500);
  const have = carried();
  const ground = onTheGround();
  const data = {
    freeBefore,
    status: out.status,
    error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 320) : null,
    carried: Object.fromEntries(c.watch.map((w) => [w, have[w] ?? 0])),
    ground,
    seconds: Math.round(out.durationMs / 100) / 10
  };
  console.log(`MEASURE ${TAG} ${arm} ${c.name} ${rep} ${JSON.stringify(data)}`);
  return data;
}

for (const c of CASES) {
  test(`${c.name}: z20d-s5's program in its inventory, line against fix`, { skip: !want(c.name), timeout: REPS * ARMS.length * 120000 + 60000 }, async (t) => {
    for (const arm of ARMS) {
      for (let rep = 1; rep <= REPS; rep++) {
        const d = await runCase(c, arm, rep);
        t.diagnostic(`${arm} ${rep} ${JSON.stringify(d)}`);
        const k = d.carried as Record<string, number>;
        const g = d.ground as Record<string, number>;
        if (c.name !== "reserve") assert.equal(d.freeBefore, 0, "no free slot, as in the trace");
        if (c.name === "rods") {
          if (arm === "line") assert.ok(k.blaze_rod < 7, `the line throws the powder: ${k.blaze_rod} rods`);
          else {
            assert.match(String(d.error), /^inventory_full: cannot craft blaze_powder: no room for the blaze_powder it makes/);
            assert.deepEqual([k.blaze_rod, k.ender_pearl, g.blaze_powder ?? 0], [7, 15, 0], "nothing lost");
          }
        } else if (c.name === "planks") {
          if (arm === "line") assert.ok(k.oak_log < 7, `the line throws the planks: ${k.oak_log} logs`);
          else {
            assert.match(String(d.error), /^inventory_full: cannot craft oak_planks: no room/);
            assert.deepEqual([k.oak_log, g.oak_planks ?? 0], [7, 0]);
          }
        } else if (c.name === "table") {
          if (arm === "line") assert.ok(k.acacia_planks < 14, `the line throws the table: ${k.acacia_planks} planks`);
          else {
            assert.match(String(d.error), /^inventory_full: cannot craft crafting_table: no room/);
            assert.deepEqual([k.acacia_planks, g.crafting_table ?? 0], [14, 0]);
          }
        } else if (c.name === "sticks") {
          assert.equal(d.status, "ok", String(d.error));
          assert.deepEqual([k.acacia_planks, k.stick], [0, 5], "both arms: the planks' slot frees");
        } else if (c.name === "reserve") {
          if (arm === "line") {
            assert.equal(d.status, "ok", String(d.error));
            assert.deepEqual([k.oak_boat, k.oak_planks], [1, 1]);
          } else {
            assert.match(String(d.error), /^missing_ingredients: cannot craft oak_boat: the last 2 planks' worth of wood \(a stick counts half\) is kept for two more pickaxes' sticks: get more wood first/);
            assert.deepEqual([k.oak_boat, k.oak_planks], [0, 6]);
          }
        }
      }
    }
  });
}
