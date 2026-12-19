// Round 26e on the server (docs/phases/26e.md; legLogs.ts spareStemsKnobs, earlyGear.ts spareStoneShort): the spare pickaxe in the
// Nether of its stems. z26f (line 94a8e02d) carried one pickaxe and no spare from 155.7 min, a crimson trunk 2 off between
// programs at 159.4, 6 logs' worth of wood; 20f3's End-run stems wanted none (over LEG_LOGS 4), and from 191.9 it dug by hand.
// z26f's own world is not to be had (the run is alive); the place is 20f3's stems case, z18b-s2's warped forest
// (fixtures/sites/18j-z18b-s2-forest, (292.3, 42, 585.5), a warped stem 3.2 off), mobs off, vanilla perception, the End run.
// Each rep, two phases:
//   take  z26f's inventory at 159.4 (an iron pickaxe with 68 of 250 uses, 7 iron ingots, 1 cobbled deepslate, 4 oak logs,
//         9 spruce planks, 2 sticks, a table, the kit's three shields, its armour and food), the reflexes on, no program (the
//         model's turn) for STEMS26E_TAKE_S (60) at most: the line takes no stems, the fix takes them up to 16 logs' worth.
//   wear  then z26f at 174 (its iron pickaxe broken, 1 ingot left) with the wood the take left, in a sealed netherrack mass in
//         the Nether's sky (3 wide, 3 high, barrier round it), the reflexes off: mc.goTo east through it in legs of 20 to
//         STEMS26E_WALK (200) blocks, 9f's pickaxes made of the wood on the way (pickaxe_first). Counted: the pickaxes made, the
//         digs with a pickaxe and by hand, the blocks walked, the seconds.
// STEMS26E_ARM line|fix|ab (default ab: the line in the odd reps, the fix in the even), STEMS26E_REPS (default 6: 3 an arm
// with ab), STEMS26E_WALK 0 skips the wear. One MEASURE line a rep. STEMS26E_ASSERT=0 only measures.
// Run with: npm run test:file -- --keep src/body/legLogs26e.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { forgetStonePickaxeStood, logsWorth, spareStemsKnobs } from "./legLogs";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wayFoodKnobs } from "./wayFood";

const TAG = "[26e]";
const ARM = (process.env.STEMS26E_ARM ?? "ab").trim();
const REPS = Number(process.env.STEMS26E_REPS ?? 6);
const TAKE_S = Number(process.env.STEMS26E_TAKE_S ?? 60);
const WALK = Number(process.env.STEMS26E_WALK ?? 200);
const CHECK = process.env.STEMS26E_ASSERT !== "0";
const KNOB = spareStemsKnobs.on;

const FOREST = "18j-z18b-s2-forest";
const START = { x: 292.3, y: 42, z: 585.5 };
/** The wear's netherrack mass in the Nether's sky: the bot at its west end (NB.x - 2), the mass from NB.x east. */
const NB = { x: 8200, y: 110, z: 8200 };
const LEG = 20;

/** z26f at 159.4 min: the pickaxe's makings and the kit (the iron pickaxe given worn, the off hand's shield worn). */
const KIT_159: Array<[string, number]> = [
  ["iron_ingot", 7], ["cobbled_deepslate", 1], ["oak_log", 4], ["spruce_planks", 9], ["stick", 2], ["crafting_table", 1],
  ["shield", 2], ["diamond_sword", 1], ["cooked_beef", 13], ["cooked_mutton", 2], ["coal", 21], ["blaze_rod", 7], ["netherrack", 64],
  ["flint_and_steel", 1], ["water_bucket", 1], ["furnace", 1], ["iron_helmet", 1]
];
const WORN: Array<[string, string]> = [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
let usedForest = false;

function carried(): Record<string, number> {
  const c: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) c[i.name] = (c[i.name] ?? 0) + i.count;
  return c;
}
const woodWords = (c: Record<string, number>): string =>
  Object.entries(c)
    .filter(([n]) => /_(planks|stem|log|hyphae|wood)$/.test(n) || n === "stick" || n === "crafting_table")
    .map(([n, k]) => `${k} ${n}`)
    .join(", ");
const pickaxesOf = (c: Record<string, number>): string => Object.entries(c).filter(([n]) => n.endsWith("_pickaxe")).map(([n, k]) => `${n}${k > 1 ? ` x${k}` : ""}`).join(", ") || "none";

before(async () => {
  arena = await openArena("Stems26e");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
  wayFoodKnobs.hunt = false;
});

after(async () => {
  spareStemsKnobs.on = KNOB;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  wayFoodKnobs.hunt = true;
  if (arena) {
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
    forgetStonePickaxeStood(arena.bot);
    await nether(`forceload remove ${NB.x - 8} ${NB.z - 8} ${NB.x + WALK + 8} ${NB.z + 8}`).catch(() => undefined);
    if (usedForest) {
      await arena.cmd("gamerule spawn_mobs true").catch(() => undefined);
      await unloadSite(nether, readSite(FOREST)).catch(() => undefined);
    }
    await ow("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
    await sleep(1500);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The body free: no program, no reaction, nothing pressed. */
async function quiet(): Promise<void> {
  const bot = arena.bot;
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the last program over", 15000).catch(() => undefined);
  }
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function toNetherPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** z18b-s2's warped forest patched back where it lies in the server's own Nether (20f3's), the bot at 18j's spot. */
async function atTheForest(): Promise<void> {
  const SITE = readSite(FOREST);
  const K = SITE.kept;
  const bot = arena.bot;
  await quiet();
  if (!usedForest) {
    await arena.cmd("gamerule spawn_mobs false");
    usedForest = true;
  }
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await toNetherPlace({ x: Math.floor((K.x0 + K.x1) / 2) + 0.5, y: 128, z: Math.floor((K.z0 + K.z1) / 2) + 0.5 });
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 4, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

/** The case's inventory given (stacks one by one), the worn pieces put on, the iron pickaxe worn to z26f's 68 of 250; checked. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000).catch(() => undefined);
  for (const [slot, item] of WORN) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const wanted: Record<string, number> = {};
  for (const [name, n] of KIT_159) {
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[name] = (wanted[name] ?? 0) + n;
  }
  await cmd("give {bot} minecraft:iron_pickaxe[damage=182] 1");
  wanted.iron_pickaxe = 1;
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
}

/** The wear's mass laid again: barrier round, netherrack 3 wide and 3 high from NB.x east, an open pocket west of it. */
async function layMass(): Promise<void> {
  const x0 = NB.x - 4;
  const x1 = NB.x + WALK + 4;
  await nether(`forceload add ${x0} ${NB.z - 4} ${x1} ${NB.z + 4}`);
  for (let i = 0; i < 50; i++) {
    const r = await nether(`fill ${x0} ${NB.y - 2} ${NB.z - 2} ${x1} ${NB.y + 3} ${NB.z + 2} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  await nether(`fill ${x0 + 1} ${NB.y - 1} ${NB.z - 1} ${x1 - 1} ${NB.y + 2} ${NB.z + 1} minecraft:netherrack`);
  await nether(`fill ${x0 + 1} ${NB.y} ${NB.z - 1} ${NB.x - 1} ${NB.y + 1} ${NB.z + 1} minecraft:air`);
  await nether(`kill @e[type=!minecraft:player,x=${x0},y=${NB.y - 3},z=${NB.z - 3},dx=${x1 - x0},dy=8,dz=6]`);
}

async function rep(arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  spareStemsKnobs.on = arm === "fix";
  setEndRun(bot, true);
  await atTheForest();
  await kit();
  await toNetherPlace(START, 90);
  await eventually(() => bot.entity.onGround, "on the ground", 10000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await readyShield(bot).catch(() => false);

  // The take: the reflexes on, no program.
  const before = carried();
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const reactions: string[] = [];
  let running = 0;
  let lastEnd = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    running += 1;
    if (/^(leg_logs|early_gear|room|junk_out|pick_up)$/.test(d.name)) reactions.push(`${sec()} start ${d.name}: ${d.why.slice(0, 240)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    running = Math.max(0, running - 1);
    lastEnd = Date.now();
    if (/^(leg_logs|early_gear|room|junk_out|pick_up)$/.test(d.name)) reactions.push(`${sec()} end ${d.name}: ${String(d.outcome ?? "").slice(0, 200)}`);
  };
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("death", onDeath);
  arena.body.reflexes.start();
  try {
    const done = (): boolean => (arm === "line" || logsWorth(carried()) >= 16) && running === 0 && Date.now() - lastEnd > 8000 && Date.now() - t0 > 12000;
    await eventually(done, "the take settled", TAKE_S * 1000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    await quiet();
  }
  const took = carried();
  const stems = (took.warped_stem ?? 0) + (took.crimson_stem ?? 0) - (before.warped_stem ?? 0) - (before.crimson_stem ?? 0);
  const takeSeconds = Math.round((Date.now() - t0) / 100) / 10;

  // The wear: z26f at 174 (the iron pickaxe broken, 1 ingot), the wood the take left, a walk east through netherrack.
  let wear: Record<string, unknown> = { skipped: true };
  if (WALK > 0) {
    await layMass();
    await toNetherPlace({ x: NB.x - 1.5, y: NB.y, z: NB.z + 0.5 }, -90);
    await eventually(() => bot.entity.onGround && bot.blockAt(new Vec3(NB.x, NB.y, NB.z))?.name === "netherrack", "in the mass's pocket", 30000);
    await cmd("clear {bot} minecraft:iron_pickaxe");
    await cmd("clear {bot} minecraft:iron_ingot 6");
    await eventually(() => (carried().iron_pickaxe ?? 0) === 0 && (carried().iron_ingot ?? 0) === 1, "z26f at 174: no pickaxe, 1 ingot", 8000);
    const startWood = logsWorth(carried());
    const made: string[] = [];
    const onPick = (what: unknown): void => {
      const m = /made an? ([a-z_]+_pickaxe)/.exec(String(what));
      made.push(m ? m[1] : `none (${String(what).slice(0, 120)})`);
    };
    bot.on("pickaxe_first" as never, onPick as never);
    const w0 = Date.now();
    let reached = 0;
    let stop = "";
    try {
      for (let k = 1; k * LEG <= WALK; k++) {
        try {
          await arena.body.api().goTo({ x: NB.x + k * LEG, y: NB.y, z: NB.z }, { range: 1, timeoutMs: 240000 });
        } catch (error) {
          stop = `leg ${k}: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`;
          break;
        }
        reached = Math.round(bot.entity.position.x - NB.x);
      }
    } finally {
      bot.removeListener("pickaxe_first" as never, onPick as never);
      await quiet();
    }
    reached = Math.max(reached, Math.round(bot.entity.position.x - NB.x));
    const end = carried();
    const wooden = made.filter((m) => m === "wooden_pickaxe").length;
    // The digs: the mass's cells dug (air now, as the client sees them); a pickaxe's use each, the rest by hand.
    let dug = 0;
    for (let x = NB.x; x <= NB.x + WALK + 3; x++) for (let y = NB.y; y <= NB.y + 2; y++) for (let z = NB.z - 1; z <= NB.z + 1; z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "air") dug += 1;
    const wornNow = bot.inventory.items().filter((i) => i.name === "wooden_pickaxe").reduce((n, i) => n + (i.durabilityUsed ?? 0), 0);
    const broken = wooden - (end.wooden_pickaxe ?? 0);
    const byPick = broken * 59 + wornNow;
    wear = {
      startWood,
      endWood: logsWorth(end),
      made: wooden,
      madeOther: made.filter((m) => m !== "wooden_pickaxe").slice(0, 4),
      broken,
      dug,
      byPick,
      byHand: Math.max(0, dug - byPick),
      reached,
      of: WALK,
      stop: stop || "none",
      pickaxes: pickaxesOf(end),
      seconds: Math.round((Date.now() - w0) / 100) / 10
    };
  }
  bot.removeListener("death", onDeath);
  const data = {
    take: { wood: { before: woodWords(before), after: woodWords(took) }, worth: [logsWorth(before), logsWorth(took)], stems, seconds: takeSeconds, reactions: reactions.slice(0, 10) },
    wear,
    deaths
  };
  console.log(`MEASURE ${TAG} ${arm} ${n} ${JSON.stringify(data)}`);
  return { stems, wear, deaths };
}

for (let n = 1; n <= REPS; n++) {
  const arm: "line" | "fix" = ARM === "ab" ? (n % 2 === 1 ? "line" : "fix") : ARM === "line" ? "line" : "fix";
  test(`26e #${n} (${arm}): the End run's Nether, one pickaxe and no spare, a trunk in sight: the stems for the wooden pickaxes, then the wear`, { timeout: (TAKE_S + 120 + (WALK > 0 ? 900 : 0)) * 1000 }, async (t) => {
    const d = await rep(arm, n);
    t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
    if (!CHECK) return;
    if (arm === "fix") assert.ok((d.stems as number) > 0, "the fix: stems taken for the spare");
    else assert.equal(d.stems, 0, "the line: no stems at 6 logs' worth");
  });
}
