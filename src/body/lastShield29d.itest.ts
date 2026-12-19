// Round 29d on the server (docs/phases/29d.md): the shield's ingot before the iron pickaxe's (lastShield.ts shieldIronKnobs.first,
// earlyGear.ts shieldPlan). z29d (snap-6eb85cfd) carried its last shield alone from 170.2 min in the Nether, under 21c's mark from
// 275.44 (102 of 336 at 275.75), with 1 iron ingot, 17 oak planks, 2 crafting tables, four stone pickaxes and a diamond sword; its
// quiet moment at 276.20 made nothing ("kept for the iron_pickaxe (3)"), the shield broke at 291.67 on a fortress bridge and the bot
// died 9.5 s later. The case is the kit (21c's drill: a walled Nether site, netherrack floor, barriers round and over it).
// Cases (LS29D_CASES, default "z29d-276,z29d-291"):
//  - "z29d-276": the model's result at 276.198 (2 free slots), the shield in the off hand at 102 of 336: the last one under the mark.
//  - "z29d-291": the state record at 291.73, 3.6 s after the break: first the shield at 2 of 336 in the off hand, then the off hand
//    emptied by command, which 5r's break watch (shield.ts watchShieldBreak, its own listener for the step) reads as a break (the
//    slot emptied with 334 of 336 used: shieldBroke's WORN_AT): none left after a break.
// The golden helmet is whole (the run's was at 27 of 77: the gold's chore kept out of the drill, as 21c's), no mob spawns.
// Each rep: the reflexes on with no program for LS29D_QUIET_MS (25 s; ends once a new shield is in the off hand and the reaction over).
// Arms (LS29D_ARMS, default "line,fix", in turn in each rep, the order turned every other rep): "line" (shieldIronKnobs.first false:
// the iron pickaxe's 3 first) and "fix" (on).
// One MEASURE line a rep: the new shield (when, the off hand's uses), the shields, the ingots, planks and tables after, the
// early gear's reactions. Env: LS29D_REPS (default 4). Run (one job at a time on a test server of its own):
//   LS29D_REPS=4 npm run test:file -- --keep src/body/lastShield29d.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { walledCells } from "./breakOff";
import { forgetGearFailures } from "./earlyGear";
import { shieldIronKnobs } from "./lastShield";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { shieldBrokeSinceSpawn, watchShieldBreak } from "./shield";
import { usesLeftShare } from "./tools";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

const CASES = (process.env.LS29D_CASES ?? "z29d-276,z29d-291").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.LS29D_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LS29D_REPS ?? 4);
const QUIET_MS = Number(process.env.LS29D_QUIET_MS ?? 25_000);

/**
 * The walled site in the Nether: 21c's own (x 1240, z 1000), rebuilt each rep. Not x 1300: a bastion remnant of the tests' seed
 * lies about (1322, 996), and its zone (48 from its middle) started leave_bastion there in the drill's first try.
 */
const W = { x: 1240, z: 1000, top: 40, half: 12 };

interface Kit {
  /** The off hand's shield damage at the start (336 uses): 234 leaves z29d's 102 at 275.75, 334 the 2 of the break's. */
  damage: number;
  /** The off hand emptied by command after the start (the break: none left). */
  breaks: boolean;
  carried: Array<[string, number]>;
  /** The stone pickaxes' damage (131 uses). */
  pickaxes: number[];
}

const KITS: Record<string, Kit> = {
  // The model's result at 276.198 (the worn pieces and the shield taken out): 34 stacks, 2 free slots.
  "z29d-276": {
    damage: 234,
    breaks: false,
    pickaxes: [121, 119, 84, 9],
    carried: [
      ["diamond_sword", 1], ["iron_ingot", 1], ["oak_planks", 17], ["crafting_table", 2], ["netherrack", 227], ["arrow", 36], ["cooked_porkchop", 31],
      ["raw_gold", 17], ["ender_pearl", 14], ["feather", 8], ["warped_nylium", 8], ["brown_mushroom", 7], ["oak_door", 3], ["soul_sand", 3], ["stick", 3],
      ["bone", 2], ["string", 2], ["blackstone", 1], ["bow", 1], ["charcoal", 1], ["cobbled_deepslate", 1], ["furnace", 1], ["iron_helmet", 1],
      ["oak_boat", 1], ["shroomlight", 1], ["water_bucket", 1]
    ]
  },
  // The state record at 291.73 (the worn pieces taken out); the stone pickaxes as read at 289.64 (12, 19, 104 and 8 of 131).
  "z29d-291": {
    damage: 334,
    breaks: true,
    pickaxes: [119, 112, 27, 123],
    carried: [
      ["diamond_sword", 1], ["iron_ingot", 1], ["oak_planks", 17], ["crafting_table", 2], ["netherrack", 160], ["arrow", 34], ["cooked_porkchop", 22],
      ["raw_gold", 12], ["ender_eye", 14], ["feather", 8], ["brown_mushroom", 7], ["crimson_stem", 4], ["oak_door", 3], ["soul_sand", 3], ["stick", 3],
      ["bone", 2], ["string", 2], ["blaze_rod", 1], ["bow", 1], ["charcoal", 1], ["iron_helmet", 1], ["nether_brick_fence", 1], ["oak_boat", 1],
      ["water_bucket", 1]
    ]
  }
};

let arena: Arena;

before(async () => {
  arena = await openArena("LastShield29d");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await inDim("the_nether", `forceload add ${W.x - W.half - 1} ${W.z - W.half - 1} ${W.x + W.half + 1} ${W.z + W.half + 1}`);
});

after(async () => {
  shieldIronKnobs.first = true;
  arena?.body.reflexes.stop();
  await inDim("the_nether", `kill @e[type=!minecraft:player,${box()}]`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
});

const box = (): string => `x=${W.x - W.half - 1},y=${W.top - 2},z=${W.z - W.half - 1},dx=${2 * W.half + 2},dy=12,dz=${2 * W.half + 2}`;

/** The site rebuilt (a netherrack floor at top-1, air to top+8, barriers round and over it), its mobs and items gone. */
async function site(): Promise<void> {
  await fillIn("the_nether", { x: W.x - W.half - 1, y: W.top - 2, z: W.z - W.half - 1 }, { x: W.x + W.half + 1, y: W.top + 9, z: W.z + W.half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: W.x - W.half, y: W.top, z: W.z - W.half }, { x: W.x + W.half, y: W.top + 8, z: W.z + W.half }, "minecraft:air");
  await fillIn("the_nether", { x: W.x - W.half, y: W.top - 1, z: W.z - W.half }, { x: W.x + W.half, y: W.top - 1, z: W.z + W.half }, "minecraft:netherrack");
  await inDim("the_nether", `kill @e[type=!minecraft:player,${box()}]`);
  await inDim("the_nether", `kill @e[type=!minecraft:player,${box()}]`);
}

const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  return out;
};
const offLeft = (): number => {
  const item = arena.bot.inventory.slots[45];
  return item?.name === "shield" ? Math.round(usesLeftShare(item) * 336) : -1;
};
const shieldUses = (): number[] => {
  const out: number[] = [];
  if (arena.bot.inventory.slots[45]?.name === "shield") out.push(offLeft());
  for (const i of arena.bot.inventory.items()) if (i.name === "shield") out.push(Math.round(usesLeftShare(i) * 336));
  return out;
};
const freeSlots = (): number => 36 - arena.bot.inventory.items().length;

/** The bot in the site, in the case's kit, healed, facing north (yaw 180); for a break, the off hand emptied as 5r's watch reads it. */
async function setUp(kit: Kit): Promise<{ broken: boolean }> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await sleep(300);
  await site();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  // A fresh start (a respawn's): the gear's failures and the shield's breaks forgotten.
  forgetGearFailures(bot);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await inDim("the_nether", `tp {bot} ${W.x + 0.5} ${W.top} ${W.z + 0.5} 180 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (W.x + 0.5)) < 0.4 && Math.abs(bot.entity.position.z - (W.z + 0.5)) < 0.4 && bot.entity.onGround, "in the Nether site", 20000);
  await eventually(() => bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "netherrack" && bot.inventory.items().length === 0, "the site and an empty inventory at the client", 10000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  for (const [item, n] of kit.carried) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  for (const damage of kit.pickaxes) await arena.cmd(`give {bot} minecraft:stone_pickaxe[damage=${damage}] 1`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with minecraft:shield[damage=${kit.damage}]`);
  const given = (): boolean => kit.carried.every(([item, n]) => (carried()[item] ?? 0) >= n) && (carried().stone_pickaxe ?? 0) === kit.pickaxes.length;
  await eventually(() => offLeft() === 336 - kit.damage && given() && bot.inventory.slots[8]?.name === "diamond_boots", "the kit at the client", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "healed and fed", 5000);
  if (!kit.breaks) return { broken: false };
  // The break: 5r's watch (the reflexes' own while they run; here its own for the step) reads the emptied slot of a shield worn to 2.
  const stop = watchShieldBreak(bot, () => undefined);
  try {
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:air");
    await eventually(() => bot.inventory.slots[45] === null || bot.inventory.slots[45] === undefined, "the off hand empty at the client", 5000);
    await eventually(() => shieldBrokeSinceSpawn(bot), "the break read", 3000).catch(() => undefined);
  } finally {
    stop();
  }
  return { broken: shieldBrokeSinceSpawn(bot) };
}

interface Quiet {
  madeAt: number | null;
  lines: string[];
}

/** The reflexes on with no program, QUIET_MS at most: the early gear's reactions; ends once a new shield is on and the reaction over. */
async function quiet(arm: string): Promise<Quiet> {
  const bot = arena.bot;
  const lines: string[] = [];
  const t0 = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}: ${d.why.slice(0, 240)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} end ${d.name}: ${String(d.outcome ?? "").slice(0, 260)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  shieldIronKnobs.first = arm === "fix";
  const before = offLeft();
  let madeAt: number | null = null;
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < QUIET_MS) {
      if (madeAt === null && offLeft() > before) madeAt = (Date.now() - t0) / 1000;
      if (madeAt !== null && arena.body.reflexes.reacting === null) break;
      await sleep(200);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    shieldIronKnobs.first = true;
  }
  return { madeAt, lines };
}

for (const name of CASES) {
  const kit = KITS[name];
  if (!kit) throw new Error(`no case ${name}`);
  for (let rep = 1; rep <= REPS; rep++) {
    const order = rep % 2 === 0 ? [...ARMS].reverse() : ARMS;
    for (const arm of order) {
      test(`29d the shield's ingot before the iron pickaxe's, ${name} (${arm}) rep ${rep}`, { timeout: 120_000 }, async () => {
        const { broken } = await setUp(kit);
        const at = { shields: shieldUses(), off: offLeft(), free: freeSlots(), broken };
        const q = await quiet(arm);
        const inv = carried();
        const after = { shields: shieldUses(), off: offLeft(), iron: inv.iron_ingot ?? 0, planks: inv.oak_planks ?? 0, tables: inv.crafting_table ?? 0, ironPickaxe: inv.iron_pickaxe ?? 0 };
        console.log(`MEASURE ls29d ${arm} ${name} ${rep} ${JSON.stringify({ made: q.madeAt === null ? "none" : `${q.madeAt.toFixed(1)} s`, at, after, gear: q.lines.slice(0, 6) })}`);
        if (kit.breaks) assert.ok(broken, "the break read by 5r's watch");
        if (arm === "fix") {
          assert.notEqual(q.madeAt, null, `a new shield in the off hand: ${JSON.stringify(q.lines)}`);
          assert.equal(offLeft(), 336);
          assert.equal(after.iron, 0);
          assert.equal(after.tables, 2, "the table set down taken back");
          assert.deepEqual(after.shields.length, kit.breaks ? 1 : 2, "the worn one carried as the spare (21c), or the one new");
        } else {
          assert.equal(q.madeAt, null, `no shield made on the line: ${JSON.stringify(q.lines)}`);
          assert.equal(after.iron, 1, "the ingot kept for the iron pickaxe (3)");
        }
      });
    }
  }
}
