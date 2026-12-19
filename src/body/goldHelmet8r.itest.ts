// Round 8r on the server, the owner's word (2026-11-23): a golden helmet worn out or gone in the Nether is made again
// there of nether gold, only before the pearl hunt. The chain the kit line tells the model (earlyGear.ts
// netherGoldWords) with the body's own calls: mc.collect on nether_gold_ore (its vein; 2 to 6 gold_nugget a block),
// mc.craft("gold_ingot", 5) (9 nuggets each, at a crafting table: the kit's overworld logs make one, set down and taken
// back), mc.craft("golden_helmet"); then the body puts it on in the Nether by itself (7v headStep). A walled-in
// netherrack site in the Nether (barriers round and over it), 16 nether_gold_ore set in a wall, the Nether kit
// without a golden helmet (z4b-s2 after 205.4 min: the iron helmet worn, no gold carried).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 8r -- npx tsx --test --test-concurrency=1 src/body/goldHelmet8r.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test, type TestContext } from "node:test";
import { normalizeDimension } from "../core/worldState";
import { kitLine } from "./earlyGear";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

/** The site: a netherrack floor 2·HALF+1 across at TOP-1, air to TOP+8, barriers round and over it. */
const SITE = { x: 1700, z: 1700, top: 40, half: 8 };
const ORES = 16;

async function buildSite(): Promise<void> {
  const { x, z, top, half } = SITE;
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 9, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:netherrack");
  // A netherrack wall 4 east, its face of nether gold ore: 8 long, 2 high (one vein of 16).
  await fillIn("the_nether", { x: x + 5, y: top, z: z - 4 }, { x: x + 6, y: top + 2, z: z + 3 }, "minecraft:netherrack");
  await fillIn("the_nether", { x: x + 4, y: top, z: z - 4 }, { x: x + 4, y: top + 1, z: z + 3 }, "minecraft:nether_gold_ore");
}

const inSite = (): string => `x=${SITE.x - SITE.half - 1},y=${SITE.top - 2},z=${SITE.z - SITE.half - 1},dx=${2 * SITE.half + 2},dy=12,dz=${2 * SITE.half + 2}`;

async function toSite(): Promise<void> {
  const bot = arena.bot;
  await inDim("the_nether", `tp ${bot.username} ${SITE.x + 0.5} ${SITE.top} ${SITE.z + 0.5} -90 0`);
  await eventually(() => normalizeDimension(bot.game.dimension) === "the_nether" && Math.abs(bot.entity.position.x - (SITE.x + 0.5)) < 0.6 && bot.entity.onGround, "at the Nether site", 20000);
  await eventually(() => bot.blockAt(bot.entity.position.offset(4, 0, 0).floored())?.name === "nether_gold_ore", "the ore wall seen", 10000);
}

const head = (): string | null => arena.bot.inventory.slots[5]?.name ?? null;
/** What is carried (the 36 slots), not worn. */
const inv = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  return out;
};
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

/** The Nether kit z4b-s2 had after the helmet broke: iron worn but the head `head`, a shield, food, the kit's 8 logs, a door (no door-making moment). */
async function kit(headItem: string | null, pickaxe: string): Promise<void> {
  const pieces: Array<[string, string]> = [["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]];
  if (headItem) pieces.unshift(["head", headItem]);
  for (const [slot, item] of pieces) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["stone_sword", 1], [pickaxe, 1], ["oak_log", 8], ["cooked_beef", 20], ["oak_door", 3]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (inv().oak_door ?? 0) === 3 && arena.bot.inventory.slots[8]?.name === "iron_boots", "the kit", 5000);
}

/** The program the kit line tells the model to write: the ore until 45 nuggets, 5 ingots, the helmet. */
const PROGRAM = `
const mined = [];
while ((mc.inventory().gold_nugget ?? 0) < 45 && mc.findBlocks("nether_gold_ore", { maxDistance: 16 }).length > 0) {
  const r = await mc.collect("nether_gold_ore", 1);
  mined.push(r.mined);
}
const nuggets = mc.inventory().gold_nugget ?? 0;
const ingots = await mc.craft("gold_ingot", 5);
const helmet = await mc.craft("golden_helmet");
return { mined, nuggets, ingots: ingots.crafted, helmet: helmet.crafted, table: helmet.table ?? null };
`;

/** Runs `body` with the reflexes on; they are stopped and settled after. */
async function withReflexes<T>(body: () => Promise<T>): Promise<T> {
  arena.body.reflexes.start();
  try {
    return await body();
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
}

before(async () => {
  arena = await openArena("GoldHelmetBot");
  useArena(arena);
  await arena.cmd("gamerule spawn_mobs false");
  await buildSite();
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`).catch(() => undefined);
  await inDim("the_nether", `forceload remove ${SITE.x - SITE.half - 1} ${SITE.z - SITE.half - 1} ${SITE.x + SITE.half + 1} ${SITE.z + SITE.half + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await buildSite();
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await sleep(300);
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await toSite();
  await sleep(500);
});

describe("a new golden helmet of nether gold (8r)", () => {
  test("gone (the iron helmet worn, no gold, a stone pickaxe, no table): the kit line says the rule; the model's program ends with a golden helmet, the body puts it on", async (t: TestContext) => {
    await kit("iron_helmet", "stone_pickaxe");
    const before = kitLine(arena.bot);
    // 20d2 (docs/phases/20d2.md): the kit line's words as earlyGear.ts netherGoldWords says them since 11s (84a245de) and 18g
    // (the first job's words); the pattern before predated both.
    assert.match(before ?? "", /No golden helmet in the Nether \(piglins attack anyone wearing no gold: keep away from them until it is on; 0 gold_ingot, 0 gold_nugget carried, 0 of 5 ingots' worth\): the first job here, before the fortress or the pearls: nether_gold_ore near you/);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const out = await withReflexes(async () => {
      const run = await arena.body.runProgram(PROGRAM, { timeoutMs: 240_000 });
      await eventually(() => head() === "golden_helmet", "the golden helmet on", 30000).catch(() => undefined);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000).catch(() => undefined);
      return run;
    });
    const lines = reflexLines(cursor).filter((l) => /^(early_gear|head)/.test(l));
    const left = inv();
    t.diagnostic(`after ${((Date.now() - t0) / 1000).toFixed(0)} s: ${out.status} ${JSON.stringify(out.value ?? out.error)}; head ${head()}; gold_nugget ${left.gold_nugget ?? 0}, gold_ingot ${left.gold_ingot ?? 0}, iron_helmet ${left.iron_helmet ?? 0}, oak_log ${left.oak_log ?? 0}, crafting_table ${left.crafting_table ?? 0}; kit line now ${JSON.stringify(kitLine(arena.bot))}\n  before: ${before}\n  ${lines.join("\n  ")}`);
    assert.equal(out.status, "ok", JSON.stringify(out.error));
    const value = out.value as { nuggets: number; ingots: { count: number }; helmet: { count: number } };
    assert.ok(value.nuggets >= 45, `45 nuggets mined: ${value.nuggets}`);
    assert.equal(value.ingots.count, 5);
    assert.equal(value.helmet.count, 1);
    assert.equal(head(), "golden_helmet", "the body put it on in the Nether");
    assert.equal(left.iron_helmet ?? 0, 1, "the iron one carried");
    assert.equal(left.gold_nugget ?? 0, value.nuggets - 45, "the nuggets beyond 45 kept");
    assert.ok(lines.some((l) => /^early_gear: .*golden_helmet/.test(l)), lines.join(" | "));
    assert.ok(!/golden helmet in the Nether/.test(kitLine(arena.bot) ?? ""), "nothing more said");
  });

  test("worn out (5 %, no gold, a wooden pickaxe): the kit line says the rule; the program's new helmet is carried and said so; when the old one is gone the body puts the new one on", async (t: TestContext) => {
    await kit("golden_helmet[damage=73]", "wooden_pickaxe");
    const before = kitLine(arena.bot);
    assert.match(before ?? "", /golden_helmet 5 % left: a new one needs 5 gold_ingot \(0 carried\)\. A new golden helmet in the Nether \(0 gold_ingot, 0 gold_nugget carried\): gold from nether_gold_ore/);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const out = await withReflexes(async () => {
      const run = await arena.body.runProgram(PROGRAM, { timeoutMs: 240_000 });
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000).catch(() => undefined);
      await sleep(6000);
      const carried = { head: head(), golden: inv().golden_helmet ?? 0, line: kitLine(arena.bot) };
      // The old one broken (taken off by the server, as a break leaves the slot): the body puts the new one on.
      await arena.cmd("item replace entity {bot} armor.head with minecraft:air");
      await eventually(() => head() === "golden_helmet", "the new golden helmet on", 30000).catch(() => undefined);
      return { run, carried };
    });
    const lines = reflexLines(cursor).filter((l) => /^(early_gear|head)/.test(l));
    t.diagnostic(`after ${((Date.now() - t0) / 1000).toFixed(0)} s: ${out.run.status} ${JSON.stringify(out.run.value ?? out.run.error)}; then ${JSON.stringify(out.carried)}; head now ${head()}, golden_helmet carried ${inv().golden_helmet ?? 0}\n  before: ${before}\n  ${lines.join("\n  ")}`);
    assert.equal(out.run.status, "ok", JSON.stringify(out.run.error));
    assert.equal(out.carried.head, "golden_helmet", "the old one worn on");
    assert.equal(out.carried.golden, 1, "the new one carried");
    assert.match(out.carried.line ?? "", /golden_helmet 5 % left: a new one carried \(the body puts it on when this one breaks\)/);
    assert.doesNotMatch(out.carried.line ?? "", /A new golden helmet in the Nether|needs 5 gold_ingot/);
    assert.equal(head(), "golden_helmet", "the new one on");
    assert.equal(inv().golden_helmet ?? 0, 0);
  });
});
