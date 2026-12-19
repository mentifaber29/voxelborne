// Round chk3 (docs/phases/chk3.md): lipReach24b3.itest's kit, in the order its reps give it, with reps: whether the shield
// is in the off hand when the kit is done. A rep: the bot killed and respawned (lipReach's reps end dead in the lava), the
// arena's reset, its dropped items killed, a stand in the Nether (lipReach's way to its place: a change of dimension), the kit's commands, then
// readyShield, as lipReach's kit does it ("line": once, right after the last give) or as chk3's kit does it ("fix": the three
// shields at the client first, then put on until the off hand holds it). CHK3_KIT_HOG ("busy,period" in ms) holds the
// process's thread while the kit runs, as a machine under load does (the coordinator's runs: eleven test servers at once).
// Measured: right after the gives how many of the 3 shields the client held, what readyShield said, and whether the off hand
// held the shield within 4 s (lipReach's wait).
//   CHK3_KIT=line CHK3_KIT_REPS=20 CHK3_KIT_HOG=150,250 npm run test:file -- --keep src/body/shieldKitChk3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { inventoryCount } from "./items";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.CHK3_KIT_REPS ?? 8);
const ARM = (process.env.CHK3_KIT ?? "fix").trim().toLowerCase();
const HOG = (process.env.CHK3_KIT_HOG ?? "").split(",").map(Number);
/** lipReach24b3.itest's KIT (z24c's at 107.8 min), the shields two of it and one given after. */
const KIT: Array<[string, number]> = [
  ["diamond_sword", 1], ["diamond_pickaxe", 1], ["stone_pickaxe", 1], ["cobbled_deepslate", 56], ["cobblestone", 5], ["cooked_mutton", 24], ["soul_sand", 25],
  ["coal", 24], ["gravel", 10], ["iron_ingot", 10], ["water_bucket", 1], ["oak_door", 3], ["oak_planks", 7], ["crafting_table", 1], ["flint_and_steel", 1], ["shield", 2],
  ["iron_helmet", 1]
];
/** A stand in the Nether, away from every other test's place. */
const STAND = { x: 2000, y: 100, z: 2000 };

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

function hog(): () => void {
  const [busy, period] = HOG;
  if (!(busy > 0 && period > busy)) return () => undefined;
  const timer = setInterval(() => {
    const end = Date.now() + busy;
    while (Date.now() < end) {
      // held, as a loaded machine holds the thread
    }
  }, period);
  return () => clearInterval(timer);
}

before(async () => {
  arena = await openArena("ShieldKitChk3");
  const { x, y, z } = STAND;
  await nether(`forceload add ${x - 4} ${z - 4} ${x + 4} ${z + 4}`);
  await nether(`fill ${x - 3} ${y - 1} ${z - 3} ${x + 3} ${y + 4} ${z + 3} minecraft:air`);
  await nether(`fill ${x - 2} ${y - 1} ${z - 2} ${x + 2} ${y - 1} ${z + 2} minecraft:netherrack`);
});

after(async () => {
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await nether(`forceload remove ${STAND.x - 4} ${STAND.z - 4} ${STAND.x + 4} ${STAND.z + 4}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** lipReach's kit, by the arm; what the client held right after the gives, what readyShield said, its tries. */
async function kit(): Promise<{ shieldsAfterGives: number; offHandAfterGives: string | null; said: boolean[]; tries: number }> {
  const bot = arena.bot;
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, count] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  const shieldsAfterGives = inventoryCount(bot, "shield");
  const offHandAfterGives = bot.inventory.slots[45]?.name ?? null;
  const said: boolean[] = [];
  if (ARM === "line") {
    said.push(await readyShield(bot));
    return { shieldsAfterGives, offHandAfterGives, said, tries: 1 };
  }
  await eventually(() => inventoryCount(bot, "shield") >= 3, "the shields at the client", 10000);
  const deadline = Date.now() + 8000;
  let tries = 0;
  while (bot.inventory.slots[45]?.name !== "shield" && Date.now() < deadline) {
    tries += 1;
    said.push(await readyShield(bot));
    if (bot.inventory.slots[45]?.name !== "shield") await sleep(250);
  }
  return { shieldsAfterGives, offHandAfterGives, said, tries };
}

const results: boolean[] = [];

for (let n = 1; n <= REPS; n++) {
  test(`chk3 shield kit ${ARM} ${n}: killed, respawned, the reset, into the Nether, the kit: the shield in the off hand`, { timeout: 120_000 }, async () => {
    const bot = arena.bot;
    await arena.cmd("kill {bot}");
    await eventually(() => bot.health <= 0, "dead", 5000).catch(() => undefined);
    await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000);
    await arena.reset();
    // What the death left at the stand gone (lipReach's reps die in lava, their items burnt): the kit to an empty inventory.
    await nether(`kill @e[type=minecraft:item,x=${STAND.x},y=${STAND.y},z=${STAND.z},distance=..16]`);
    await nether(`tp ${bot.username} ${STAND.x + 0.5} ${STAND.y} ${STAND.z + 0.5} 0 0`);
    await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (STAND.x + 0.5)) < 0.05 && Math.abs(bot.entity.position.z - (STAND.z + 0.5)) < 0.05, "at the stand", 30000);
    await sleep(800);
    const unhog = hog();
    let k: Awaited<ReturnType<typeof kit>>;
    try {
      k = await kit();
    } finally {
      unhog();
    }
    const on = await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield on")
      .then(() => true)
      .catch(() => false);
    results.push(on);
    console.log(`MEASURE chk3kit ${ARM} ${n} ${JSON.stringify({ on, ...k, shieldsNow: inventoryCount(bot, "shield"), offHand: bot.inventory.slots[45]?.name ?? null })}`);
    if (n === REPS) console.log(`MEASURE chk3kit ${ARM} all: the shield on in ${results.filter(Boolean).length} of ${results.length}`);
    if (ARM !== "line") assert.ok(on, "the shield in the off hand");
  });
}
