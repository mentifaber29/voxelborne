// Server tests of round 7f (docs/phases/7f.md): early gear from what is carried. Four runs of 2026-11-22 died bare in
// caves between minute 10 and 15 (z1m-s6, z1n-s6, z1n-s5, z1o-s1), skeleton arrows and zombie blows on a bot with a
// stone sword and nothing worn; z1o-s1 carried 9 leather for its last 7 minutes, z1n-s5 4, none had a shield.
//   - "leather": z1o-s1's inventory at 14.4 min (its state record; a table carried) in the quiet arena, the reflexes
//     on and no program: the leather tunic made of 8 of its 9 leather and worn, the table taken back; z1n-s5's at
//     10.0 min: the boots of its 4.
//   - "shield": 4 iron ingots, oak planks, a table carried: the first shield made and in the off hand, 3 ingots left
//     (the iron pickaxe's); 3 ingots and no iron pickaxe: nothing made.
//   - "wear": an iron chestplate, a leather cap and a shield carried, nothing worn: all put on.
//   - "ab": a skeleton 10 blocks off under a roof (a cave's light: no sun) shooting a bot with a stone sword, the
//     reflexes on: bare, and with the same inventory and 4 iron ingots after the quiet moment that makes its shield.
//     Measured per rep: the health it lost (the drops summed: it heals meanwhile), the hits, the shield's wear (its
//     durability used: a blocked arrow costs it), a death, the reactions started.
//     red1 (docs/phases/red1.md): since 8v the shield's side no longer stands behind its shield for the 30 s (7f's 0, 0 and 0):
//     the owner's block-and-kill cycle (shooterFight.ts) goes at the skeleton with the shield down and takes 0 to 2 arrows
//     for the kill. 16 reps a side on main 346432df (server 8): bare 77.5 lost (4.8 a rep, 26 hits), the shield 35 (2.2 a rep,
//     12 hits); with 3 reps a side "at most half" was red some 40 % of the time (the bare side takes 1 or 2 arrows). So the
//     reps a side 6 by default and the shield's side at most AB_SHARE of the bare side's (by the measure: 2 % red at 6 reps,
//     a shield worth nothing caught 88 %), not judged under AB_JUDGED_FROM reps (1 rep: 30 % red). The reflexes' end words
//     per rep (`ended`) show the cycle's rounds.
// The file imports nothing of the round's code, so it runs on the line's snapshot too.
// EG7F (a comma list of leather, shield, wear, ab) picks the cases, EG7F_REPS the A/B's reps a side (default 6; red1: 3 before).
// Run with: MC_SERVER=<n> tsx --test src/body/earlyGear7f.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.EG7F ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.EG7F_REPS ?? 6);
/** red1: the share of the bare side's health lost that the shield's side may lose at most (by the measure: 0.45 on average). */
const AB_SHARE = 0.8;
/** red1: under so many reps a side the sums are too noisy to judge (printed only). */
const AB_JUDGED_FROM = 3;
/** How long the skeleton shoots in a rep of the A/B. */
const AB_MS = Number(process.env.EG7F_AB_MS ?? 30000);

before(async () => {
  arena = await openArena("GearBot7f");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** What the bot carries in its 36 slots, by name (not what it wears). */
function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 9; i <= 44; i++) {
    const item = arena.bot.inventory.slots[i];
    if (item) out[item.name] = (out[item.name] ?? 0) + item.count;
  }
  return out;
}

/** The armour slots and the off hand. */
function worn(): { head: string | null; torso: string | null; legs: string | null; feet: string | null; offHand: string | null } {
  const at = (i: number): string | null => arena.bot.inventory.slots[i]?.name ?? null;
  return { head: at(5), torso: at(6), legs: at(7), feet: at(8), offHand: at(45) };
}

/** Gives the items in order, waiting for each at the client. */
async function giveAll(items: Array<[string, number]>): Promise<void> {
  for (const [item, n] of items) {
    const had = carried()[item] ?? 0;
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => (carried()[item] ?? 0) >= had + n, `${n} ${item}`, 5000);
  }
}

/** The reflexes on, no program, until `done` or `ms`; the reflex events meanwhile. */
async function quietWhile(done: () => boolean, ms: number): Promise<string[]> {
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  const until = Date.now() + ms;
  while (Date.now() < until && !done()) await sleep(100);
  // The reaction's end and its event (the table taken back after the craft).
  await sleep(1500);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  return arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 500)] : []));
}

// ---- leather ---------------------------------------------------------------------------------------

/** z1o-s1 at 14.4 min (the trace's state record), 70 s before its death in a cave. */
const Z1O_S1: Array<[string, number]> = [
  ["oak_log", 4],
  ["oak_planks", 10],
  ["stick", 1],
  ["cooked_beef", 8],
  ["coal", 16],
  ["chicken", 1],
  ["rabbit_hide", 1],
  ["rabbit_foot", 1],
  ["rabbit", 1],
  ["gray_wool", 1],
  ["oak_sapling", 1],
  ["wooden_pickaxe", 1],
  ["cooked_porkchop", 26],
  ["wooden_axe", 1],
  ["beef", 8],
  ["flint", 1],
  ["gravel", 4],
  ["stone_pickaxe", 1],
  ["smoker", 1],
  ["cobblestone", 66],
  ["stone_sword", 1],
  ["mutton", 4],
  ["white_wool", 2],
  ["crafting_table", 1],
  ["leather", 9]
];

/** z1n-s5 at 10.0 min, 50 s before its death. */
const Z1N_S5: Array<[string, number]> = [
  ["spruce_log", 2],
  ["spruce_planks", 26],
  ["cooked_rabbit", 1],
  ["cooked_beef", 4],
  ["raw_copper", 9],
  ["diorite", 5],
  ["stick", 7],
  ["dirt", 8],
  ["leather", 4],
  ["wooden_axe", 1],
  ["coal", 6],
  ["gravel", 2],
  ["cobblestone", 175],
  ["crafting_table", 1],
  ["andesite", 1],
  ["mossy_cobblestone", 13],
  ["stone_pickaxe", 1],
  ["stone_sword", 1],
  ["smoker", 1]
];

describe("7f: leather pieces from the leather carried, between programs", () => {
  test("z1o-s1's inventory at 14.4 min: the tunic of 8 of its 9 leather, worn; the table carried set down and taken back", { skip: !want("leather"), timeout: 90000 }, async (t) => {
    await giveAll(Z1O_S1);
    // Since 7p the body goes on to its next chores (the spare pickaxe at the table set down again; quiet moments every
    // 5 s): the reflexes are stopped only once the tunic is worn and the table has stayed carried for 7 s, or the
    // table would be left standing by the stop (the coordinator's review, 7v's A/B: 2 of 5 on both sides before).
    let tableSince = 0;
    const settledWithTable = (): boolean => {
      const has = worn().torso === "leather_chestplate" && (carried().crafting_table ?? 0) > 0;
      if (!has) tableSince = 0;
      else if (tableSince === 0) tableSince = Date.now();
      return has && Date.now() - tableSince >= 7000;
    };
    const events = await quietWhile(settledWithTable, 45000);
    const inv = carried();
    t.diagnostic(JSON.stringify({ events, worn: worn(), leather: inv.leather ?? 0, table: inv.crafting_table ?? 0 }));
    assert.equal(worn().torso, "leather_chestplate", `the tunic worn: ${JSON.stringify(events)}`);
    assert.equal(inv.leather, 1);
    assert.equal(inv.crafting_table, 1, "the table taken back");
    assert.equal(worn().head, null, "no cap of the one leather left");
  });

  test("z1n-s5's inventory at 10.0 min: the boots of its 4 leather, worn", { skip: !want("leather"), timeout: 90000 }, async (t) => {
    await giveAll(Z1N_S5);
    const events = await quietWhile(() => worn().feet === "leather_boots" && (carried().crafting_table ?? 0) > 0, 25000);
    t.diagnostic(JSON.stringify({ events, worn: worn(), leather: carried().leather ?? 0 }));
    assert.equal(worn().feet, "leather_boots", `the boots worn: ${JSON.stringify(events)}`);
    assert.equal(carried().leather ?? 0, 0);
  });
});

// ---- the shield ------------------------------------------------------------------------------------

describe("7f: the first shield of an iron ingot, between programs", () => {
  // 7p: the iron budget (ironBudget.ts) makes the iron pickaxe of the 3 the shield left for it, in the next moment.
  test("4 iron ingots, oak planks, a table carried: the shield made and in the off hand, 3 ingots left for the pickaxe (since 7p made of them next)", { skip: !want("shield"), timeout: 60000 }, async (t) => {
    await giveAll([
      ["stone_sword", 1],
      ["stone_pickaxe", 1],
      ["iron_ingot", 4],
      ["oak_planks", 10],
      ["crafting_table", 1]
    ]);
    const events = await quietWhile(() => worn().offHand === "shield" && (carried().iron_pickaxe ?? 0) > 0 && (carried().crafting_table ?? 0) > 0, 30000);
    t.diagnostic(JSON.stringify({ events, worn: worn(), iron: carried().iron_ingot ?? 0, planks: carried().oak_planks ?? 0 }));
    assert.equal(worn().offHand, "shield", `the shield in the off hand: ${JSON.stringify(events)}`);
    assert.ok(events.some((e) => /^early_gear: no shield, 4 iron ingots carried \(3 left for the iron pickaxe\)/.test(e)), "the shield first, of 1 of the 4");
    assert.equal(carried().iron_pickaxe ?? 0, 1, "7p: the iron pickaxe of the other 3");
    assert.equal(carried().iron_ingot ?? 0, 0);
    assert.equal(carried().oak_planks, 2, "6 for the shield, 2 for the pickaxe's sticks");
    assert.equal(carried().crafting_table, 1, "the table taken back");
  });

  // 7p: the iron budget (ironBudget.ts) makes the iron pickaxe of the 3 the shield kept for it.
  test("3 iron ingots and no iron pickaxe: no shield (the pickaxe's 3 kept); since 7p the iron pickaxe made of them", { skip: !want("shield"), timeout: 60000 }, async (t) => {
    await giveAll([
      ["stone_sword", 1],
      ["stone_pickaxe", 1],
      ["iron_ingot", 3],
      ["oak_planks", 10],
      ["crafting_table", 1]
    ]);
    const events = await quietWhile(() => worn().offHand === "shield" || (carried().shield ?? 0) > 0 || (carried().iron_pickaxe ?? 0) > 0, 12000);
    t.diagnostic(JSON.stringify({ events, worn: worn(), iron: carried().iron_ingot ?? 0 }));
    assert.equal(worn().offHand, null);
    assert.equal(carried().shield ?? 0, 0);
    assert.equal(carried().iron_pickaxe ?? 0, 1, JSON.stringify(events));
    assert.equal(carried().iron_ingot ?? 0, 0);
  });
});

// ---- what is carried put on -------------------------------------------------------------------------

describe("7f: armour and a shield carried, not worn: put on between programs", () => {
  test("an iron chestplate, a leather cap and a shield carried, nothing worn: all put on", { skip: !want("wear"), timeout: 60000 }, async (t) => {
    await giveAll([
      ["stone_sword", 1],
      ["iron_chestplate", 1],
      ["leather_helmet", 1],
      ["shield", 1]
    ]);
    const events = await quietWhile(() => worn().torso === "iron_chestplate" && worn().head === "leather_helmet" && worn().offHand === "shield", 15000);
    t.diagnostic(JSON.stringify({ events, worn: worn() }));
    assert.deepEqual(worn(), { head: "leather_helmet", torso: "iron_chestplate", legs: null, feet: null, offHand: "shield" }, JSON.stringify(events));
  });
});

// ---- the A/B: a skeleton at 10 ------------------------------------------------------------------------

/** A roof 4 up over the whole arena with light blocks under it: a cave's dark for the skeleton (no sun), nothing spawns. */
async function roof(): Promise<void> {
  await h.fill(arena.at(-12, 4, -12), arena.at(12, 4, 12), "stone");
  for (let dx = -12; dx <= 12; dx += 6) {
    for (let dz = -12; dz <= 12; dz += 6) {
      const p = arena.at(dx, 3, dz);
      await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
    }
  }
  await eventually(() => h.nameAt(arena.at(0, 4, 0)) === "stone" && h.nameAt(arena.at(-12, 4, 12)) === "stone", "the roof at the client", 8000);
}

interface AbRep {
  side: "bare" | "shield";
  rep: number;
  offHand: string | null;
  lost: number;
  hits: number;
  /** The off hand's shield: its durability used during the rep (a block costs it). */
  shieldWear: number;
  died: boolean;
  skeletonDead: boolean;
  started: string[];
  /** red1: the reflexes' end words in the rep (the cycle's rounds and how each block phase ended). */
  ended: string[];
}

/** The durability used of what the off hand holds (prismarine-item reads the damage component). */
const offHandWear = (): number => (arena.bot.inventory.slots[45] as { durabilityUsed?: number } | null | undefined)?.durabilityUsed ?? 0;

async function abRep(side: AbRep["side"], rep: number): Promise<AbRep> {
  const { bot } = arena;
  await roof();
  // The same carried on both sides; the shield's side 4 iron ingots more, of which the quiet moment makes its shield.
  await giveAll([
    ["stone_sword", 1],
    ["stone_pickaxe", 1],
    ["oak_planks", 10],
    ["cobblestone", 32],
    ["cooked_beef", 8],
    ["crafting_table", 1],
    ...(side === "shield" ? ([["iron_ingot", 4]] as Array<[string, number]>) : [])
  ]);
  // The quiet moment first (both sides alike): the shield's side waits for its shield.
  await quietWhile(() => side === "bare" || worn().offHand === "shield", side === "bare" ? 6000 : 20000);
  const offHand = worn().offHand;
  // Health and food full again for the measure.
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(500);
  const o = arena.origin;
  await h.run(`tp ${bot.username} ${o.x + 0.5} ${o.y} ${o.z + 0.5} 90 0`);
  let lost = 0;
  let hits = 0;
  let died = false;
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) {
      lost += last - bot.health;
      hits += 1;
    }
    last = bot.health;
  };
  const onDeath = (): void => {
    died = true;
  };
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`.slice(0, 160));
  };
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  let skeletonDead = false;
  const wear0 = offHandWear();
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    await summonArmed(h.run, `summon minecraft:skeleton ${o.x - 9.5} ${o.y} ${o.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "skeleton"), "the skeleton", 5000);
    const until = Date.now() + AB_MS;
    while (Date.now() < until && !died) {
      skeletonDead = !Object.values(bot.entities).some((e) => e.name === "skeleton" && (e as { health?: number }).health !== 0);
      if (skeletonDead) break;
      await sleep(200);
    }
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
  }
  if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
  const shieldWear = offHand === "shield" && worn().offHand === "shield" ? offHandWear() - wear0 : 0;
  const ended = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 400)] : []));
  return { side, rep, offHand, lost: Math.round(lost * 10) / 10, hits, shieldWear, died, skeletonDead, started, ended };
}

describe("7f: a skeleton at 10 blocks, bare against the bot that has just made its shield (a measure)", () => {
  test(`the shield's side loses less (${REPS} reps a side, ${AB_MS / 1000} s each)`, { skip: !want("ab"), timeout: REPS * 2 * (AB_MS + 50000) + 30000 }, async (t) => {
    const reps: AbRep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      for (const side of ["bare", "shield"] as const) {
        if (reps.length > 0) {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          await arena.reset();
        }
        const r = await abRep(side, rep);
        reps.push(r);
        t.diagnostic(JSON.stringify(r));
      }
    }
    const of = (side: AbRep["side"]): AbRep[] => reps.filter((r) => r.side === side);
    const sum = (rs: AbRep[], f: (r: AbRep) => number): number => Math.round(rs.reduce((n, r) => n + f(r), 0) * 10) / 10;
    const bare = of("bare");
    const shield = of("shield");
    t.diagnostic(
      `bare: lost ${bare.map((r) => r.lost).join(", ")} (${sum(bare, (r) => r.lost)}), hits ${sum(bare, (r) => r.hits)}, deaths ${bare.filter((r) => r.died).length}; ` +
        `shield: lost ${shield.map((r) => r.lost).join(", ")} (${sum(shield, (r) => r.lost)}), hits ${sum(shield, (r) => r.hits)}, the shield's wear ${sum(shield, (r) => r.shieldWear)}, deaths ${shield.filter((r) => r.died).length}`
    );
    for (const r of shield) assert.equal(r.offHand, "shield", `the shield made before the skeleton came: ${JSON.stringify(r)}`);
    // red1: at most AB_SHARE of the bare side's (7f's "at most half" stood before 8v's cycle; see the head of this file).
    if (REPS >= AB_JUDGED_FROM) assert.ok(sum(shield, (r) => r.lost) <= AB_SHARE * sum(bare, (r) => r.lost), `the shield's side lost at most ${AB_SHARE} of the bare side's: ${JSON.stringify(reps)}`);
    else t.diagnostic(`${REPS} rep${REPS === 1 ? "" : "s"} a side: too few to judge the losses (red1: from ${AB_JUDGED_FROM})`);
  });
});
