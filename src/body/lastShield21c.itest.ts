// Round 21c on the server (docs/phases/21c.md): the last shield made again before it breaks (lastShield.ts lastShieldKnobs.on,
// earlyGear.ts shieldPlan). z21g (snap-4cf14b9f) carried one shield from 231.2 to 314.3 min in the Nether, worn to 111 of 336 by
// 238.2 and to 31 by 313.1, with a crafting table, oak logs, 1 to 5 iron ingots and an iron pickaxe; it broke on a wither
// skeleton's first blow and the bot died 20 s later. The real place matters little here (the round's brief): the case is the kit,
// laid in a walled Nether site (netherrack floor, barriers round and over it), the bot in the z21g kit of the case.
// Cases (LS21C_CASES, default "z21g-314,z21g-238"):
//  - "z21g-314": the kit at 313.1 min (1 iron ingot, 5 oak logs, a table, an iron pickaxe and sword) with the shield as the fight met
//    it, 11 of 336 at 314.21 (the run's last result); then the fight: LS21C_FIGHT wither skeletons (default 2, the run's first two;
//    stone swords, summonArmed, the attack's base 4 as 16t's: a summon with data keeps the monsters' 2, the run's blows were 2.5
//    through the iron) 4 blocks in front.
//  - "z21g-313": the same with the shield at 31 of 336 ("31/336 ALMOST BROKEN" at 313.06); the same fight.
//  - "z21g-238": the kit at 238.3 min (2 iron ingots, 2 oak planks, 7 oak logs, a table, the shield at 111 of 336); the quiet only.
// Each rep: the reflexes on with no program for LS21C_QUIET_MS (25 s; the fix ends once its new shield is in the off hand), then the
// fight with the reflexes on until the skeletons are dead, the bot is, or LS21C_FIGHT_MS (40 s).
// Arms (LS21C_ARMS, default "line,fix", run in turn in each rep, the order turned every other rep): "line" (lastShieldKnobs.on
// false: a shield only when none is left) and "fix" (on).
// One MEASURE line a rep: the new shield (when, its uses), the shields and the off hand's uses at the fight, the breaks in it, the
// time the off hand held no shield while a skeleton lived, the hurts, the lowest health, dead, the skeletons killed, the reactions.
// Env: LS21C_REPS (default 4). Run (one job at a time on a test server of its own):
//   LS21C_REPS=4 npm run test:file -- --keep src/body/lastShield21c.itest.ts
import { after, before, test } from "node:test";
import { walledCells } from "./breakOff";
import { forgetGearFailures } from "./earlyGear";
import { lastShieldKnobs } from "./lastShield";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { usesLeftShare } from "./tools";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed, testCount } from "./testing/spawnHand";

const CASES = (process.env.LS21C_CASES ?? "z21g-314,z21g-238").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.LS21C_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LS21C_REPS ?? 4);
const FIGHT = Number(process.env.LS21C_FIGHT ?? 2);
const QUIET_MS = Number(process.env.LS21C_QUIET_MS ?? 25_000);
const FIGHT_MS = Number(process.env.LS21C_FIGHT_MS ?? 40_000);

/** The walled site in the Nether (meleeRule.itest.ts's corridor lies at x 1100: this one apart from it). */
const W = { x: 1240, z: 1000, top: 40, half: 12 };

interface Kit {
  /** The shield's damage (336 uses): 325 leaves z21g's 11 at 314.2 min, 305 its 31 at 313.1, 225 its 111 at 238.2. */
  damage: number;
  carried: Array<[string, number]>;
  fight: boolean;
}

/** z21g's state record at 313.09 min (the golden helmet of 290 min worn: it broke at 313.9 in the run). */
const KIT_313: Array<[string, number]> = [
  ["iron_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["iron_ingot", 1], ["oak_log", 5], ["crafting_table", 1], ["cooked_beef", 13],
  ["cooked_porkchop", 9], ["water_bucket", 1], ["iron_helmet", 1], ["coal", 5], ["birch_door", 3], ["raw_iron", 10], ["gold_nugget", 8], ["stick", 2],
  ["feather", 16], ["raw_gold", 1], ["magma_cream", 1], ["flint", 16], ["arrow", 8], ["oak_boat", 1], ["oak_boat", 1], ["bone", 4], ["ender_pearl", 13],
  ["soul_sand", 40], ["soul_soil", 13], ["blaze_rod", 7], ["netherrack", 1]
];
const KITS: Record<string, Kit> = {
  // The shield at 314.21 (11 of 336), the fight's.
  "z21g-314": { damage: 325, fight: true, carried: KIT_313 },
  // The shield at 313.06 (31 of 336).
  "z21g-313": { damage: 305, fight: true, carried: KIT_313 },
  // z21g's state record at 238.33 min, the shield at 111 of 336 from 238.20.
  "z21g-238": {
    damage: 225,
    fight: false,
    carried: [
      ["iron_sword", 1], ["stone_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["iron_ingot", 2], ["oak_planks", 2], ["oak_log", 7], ["crafting_table", 1],
      ["cooked_beef", 23], ["cooked_porkchop", 10], ["cooked_mutton", 13], ["cooked_chicken", 3], ["water_bucket", 1], ["iron_helmet", 1], ["coal", 6],
      ["birch_door", 3], ["raw_iron", 15], ["gold_nugget", 8], ["feather", 16], ["raw_gold", 1], ["oak_boat", 1], ["oak_boat", 1], ["flint", 16], ["arrow", 7],
      ["cobbled_deepslate", 8], ["ender_pearl", 13], ["furnace", 1], ["warped_roots", 3], ["stick", 2], ["warped_nylium", 7], ["netherrack", 64], ["netherrack", 56]
    ]
  }
};

let arena: Arena;

before(async () => {
  arena = await openArena("LastShield21c");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await inDim("the_nether", `forceload add ${W.x - W.half - 1} ${W.z - W.half - 1} ${W.x + W.half + 1} ${W.z + W.half + 1}`);
});

after(async () => {
  lastShieldKnobs.on = true;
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
const skeletonsNear = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "wither_skeleton" && e.position.distanceTo(arena.bot.entity.position) <= 24).length;

/** The bot in the site, in the case's kit, healed, facing north (yaw 180). */
async function setUp(kit: Kit): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await sleep(300);
  await site();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetGearFailures(bot);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await inDim("the_nether", `tp {bot} ${W.x + 0.5} ${W.top} ${W.z + 0.5} 180 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (W.x + 0.5)) < 0.4 && Math.abs(bot.entity.position.z - (W.z + 0.5)) < 0.4 && bot.entity.onGround, "in the Nether site", 20000);
  await eventually(() => bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "netherrack" && bot.inventory.items().length === 0, "the site and an empty inventory at the client", 10000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  for (const [item, n] of kit.carried) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with minecraft:shield[damage=${kit.damage}]`);
  await eventually(() => offLeft() === 336 - kit.damage && (carried().crafting_table ?? 0) >= 1 && bot.inventory.slots[8]?.name === "iron_boots", "the kit at the client", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "healed and fed", 5000);
}

interface Quiet {
  madeAt: number | null;
  lines: string[];
}

/** The reflexes on with no program, QUIET_MS at most: the early gear's reactions; the fix's ends once a new shield is on and the reaction over. */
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
  lastShieldKnobs.on = arm === "fix";
  const before = offLeft();
  let madeAt: number | null = null;
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < QUIET_MS) {
      if (madeAt === null && shieldUses().length >= 2 && offLeft() > before) madeAt = (Date.now() - t0) / 1000;
      if (madeAt !== null && arena.body.reflexes.reacting === null) break;
      await sleep(200);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return { madeAt, lines };
}

interface Fight {
  breaks: number;
  bareMs: number;
  hurts: number;
  lowest: number;
  dead: boolean;
  killed: number;
  ms: number;
  started: string[];
  shieldLines: string[];
}

/** FIGHT wither skeletons 4 in front, the reflexes on until they are dead, the bot is, or FIGHT_MS. */
async function fight(): Promise<Fight> {
  const bot = arena.bot;
  for (let i = 0; i < FIGHT; i++) {
    const dx = FIGHT === 1 ? 0 : i % 2 === 0 ? -1 : 1;
    await summonArmed((command) => inDim("the_nether", command), `summon minecraft:wither_skeleton ${W.x + dx + 0.5} ${W.top} ${W.z - 4 + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}},attributes:[{id:"minecraft:attack_damage",base:4.0}]}`);
  }
  await eventually(() => skeletonsNear() >= FIGHT, "the skeletons at the client", 8000);
  let breaks = 0;
  let hurts = 0;
  let lowest = bot.health;
  const started: string[] = [];
  const onSlot = (slot: number, old: { name?: string } | null, now: { name?: string } | null): void => {
    if (slot === 45 && old?.name === "shield" && now?.name !== "shield") breaks += 1;
  };
  const onDamage = (p: { entityId: number }): void => {
    if (p.entityId === bot.entity?.id) hurts += 1;
  };
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${d.name}: ${d.why.slice(0, 120)}`);
  };
  bot.inventory.on("updateSlot" as never, onSlot as never);
  bot._client.on("damage_event", onDamage);
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let bareMs = 0;
  arena.body.reflexes.start();
  try {
    let last = Date.now();
    while (Date.now() - t0 < FIGHT_MS && bot.health > 0) {
      await sleep(100);
      const now = Date.now();
      if (bot.inventory.slots[45]?.name !== "shield" && skeletonsNear() > 0) bareMs += now - last;
      last = now;
      if (skeletonsNear() === 0) break;
    }
    await eventually(() => arena.body.reflexes.reacting === null || bot.health <= 0, "the reaction over", 45000).catch(() => undefined);
  } finally {
    bot.inventory.removeListener("updateSlot" as never, onSlot as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const ms = Date.now() - t0;
  const left = testCount(await inDim("the_nether", `execute if entity @e[type=minecraft:wither_skeleton,${box()}]`));
  const shieldLines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "shield" ? [e.detail.slice(0, 160)] : []));
  return { breaks, bareMs, hurts, lowest: Math.round(lowest * 10) / 10, dead: bot.health <= 0, killed: FIGHT - left, ms, started, shieldLines };
}

for (const name of CASES) {
  const kit = KITS[name];
  if (!kit) throw new Error(`no case ${name}`);
  for (let rep = 1; rep <= REPS; rep++) {
    const order = rep % 2 === 0 ? [...ARMS].reverse() : ARMS;
    for (const arm of order) {
      test(`21c the last shield, ${name} (${arm}) rep ${rep}`, { timeout: 180_000 }, async () => {
        await setUp(kit);
        const q = await quiet(arm);
        const atFight = { shields: shieldUses(), off: offLeft(), iron: carried().iron_ingot ?? 0, oakLog: carried().oak_log ?? 0, table: carried().crafting_table ?? 0 };
        let f: Fight | null = null;
        if (kit.fight && FIGHT > 0) {
          f = await fight();
          // A bot killed comes back at its spawn: the next rep's setUp takes it to the site again.
          if (f.dead) await sleep(1500);
        }
        console.log(
          `MEASURE ls21c ${arm} ${name} ${rep} ${JSON.stringify({
            made: q.madeAt === null ? "none" : `${q.madeAt.toFixed(1)} s`,
            atFight,
            ...(f ? { offAfter: offLeft(), shieldsAfter: shieldUses().length, breaks: f.breaks, bareS: Math.round(f.bareMs / 100) / 10, hurts: f.hurts, lowest: f.lowest, dead: f.dead, killed: `${f.killed}/${FIGHT}`, s: Math.round(f.ms / 100) / 10, started: f.started.slice(0, 6), shield: f.shieldLines.slice(0, 3) } : {}),
            gear: q.lines.slice(0, 4)
          })}`
        );
        // A dead bot respawns: back alive for the next rep.
        if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "respawned", 15000).catch(() => undefined);
      });
    }
  }
}
