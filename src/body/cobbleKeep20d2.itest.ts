// Round 20d2 on the server (docs/phases/20d2.md): the owner's (c) of 2026-12-04, some of the overworld's cobblestone kept in the
// Nether for spare stone pickaxes (pickaxePlan.ts cobbleKeepKnobs). z20g-s8's kit at 128.55 (the trace's state): 8 cobblestone,
// 7 blackstone, netherrack, 8 iron ingots, an iron pickaxe; there the model's mc.pillar took the cobblestone 8 to 4 (the 9f
// reserve counted the blackstone with it: 15 stone, above its 11). In a sealed box in the Nether's sky (9f's quiet box): the
// model's mc.pillar(3), then a walk 3 higher (the plugin's own tower), as 9f's "tower" case; what each took of the cobblestone,
// the blackstone and the netherrack. Arms (COBBLE20D2_ARMS, default "line,fix", turned every other rep): line
// cobbleKeepKnobs.nether off, fix on. Kits (COBBLE20D2_KITS): z128 (the run's at 128.55), z138 (at 138.42: 3 cobblestone, 24
// blackstone, 2 iron ingots: the line's towers took the last 3), iron (z128 with 10 iron ingots: "enough iron", nothing kept in
// either arm). COBBLE20D2_REPS (default 2).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "20d2 cobble" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/cobbleKeep20d2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { cobbleKeepKnobs } from "./pickaxePlan";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const ARMS = (process.env.COBBLE20D2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.COBBLE20D2_REPS ?? 2));
const KITS: Record<string, Array<[string, number]>> = {
  z128: [["cobblestone", 8], ["blackstone", 7], ["netherrack", 64], ["iron_ingot", 8], ["iron_pickaxe", 1]],
  z138: [["cobblestone", 3], ["blackstone", 24], ["netherrack", 64], ["iron_ingot", 2], ["iron_pickaxe", 1]],
  iron: [["cobblestone", 8], ["blackstone", 7], ["netherrack", 64], ["iron_ingot", 10], ["iron_pickaxe", 1]]
};
const ONLY = (process.env.COBBLE20D2_KITS ?? "z128,z138,iron").split(",").map((s) => s.trim()).filter((k) => k in KITS);
/** A sealed box in the Nether's sky, its floor netherrack (9f's), 10 high for the tower. */
const NB = { x: 8240, y: 100, z: 8240 };
const knobWas = cobbleKeepKnobs.nether;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const results: string[] = [];

before(async () => {
  arena = await openArena("Cobble20d2");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  cobbleKeepKnobs.nether = knobWas;
  for (const r of results) console.log(`COBBLE20D2 ${r}`);
  arena?.body.reflexes.stop();
  await nether(`forceload remove ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function intoBox(items: Array<[string, number]>): Promise<void> {
  const bot = arena.bot;
  await nether(`forceload add ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`);
  for (let i = 0; i < 50; i++) {
    const r = await nether(`fill ${NB.x - 5} ${NB.y - 2} ${NB.z - 5} ${NB.x + 5} ${NB.y + 12} ${NB.z + 5} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  await nether(`fill ${NB.x - 4} ${NB.y} ${NB.z - 4} ${NB.x + 4} ${NB.y + 11} ${NB.z + 4} minecraft:air`);
  await nether(`fill ${NB.x - 4} ${NB.y - 1} ${NB.z - 4} ${NB.x + 4} ${NB.y - 1} ${NB.z + 4} minecraft:netherrack`);
  await nether(`kill @e[type=!minecraft:player,x=${NB.x - 6},y=${NB.y - 3},z=${NB.z - 6},dx=12,dy=16,dz=12]`);
  await nether(`tp {bot} ${NB.x + 0.5} ${NB.y} ${NB.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(NB.x + 0.5, NB.y, NB.z + 0.5)) < 1 && bot.entity.onGround, "in the Nether box", 30000);
  await arena.cmd("clear {bot}");
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  for (const [item, n] of items) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => (carried()[item] ?? 0) >= n, `${n} ${item}`, 5000);
  }
  await sleep(600);
}

const used = (from: Record<string, number>, to: Record<string, number>, n: string): number => (from[n] ?? 0) - (to[n] ?? 0);

for (const kit of ONLY) {
  for (let rep = 1; rep <= REPS; rep++) {
    const arms = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
    for (const arm of arms) {
      test(`20d2 cobble ${kit} ${arm} #${rep}: mc.pillar(3), then the plugin's tower 3 more, in the Nether`, async (t) => {
        const bot = arena.bot;
        cobbleKeepKnobs.nether = arm === "fix" ? "on" : "off";
        await intoBox(KITS[kit]);
        const api = arena.body.api();
        const was = carried();
        let outcome = "ok";
        let afterPillar: Record<string, number> = was;
        try {
          await api.pillar(3);
          afterPillar = carried();
          await api.goTo({ x: NB.x, y: NB.y + 6, z: NB.z }, { range: 0, timeoutMs: 30000 });
        } catch (error) {
          outcome = `error: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
        }
        await sleep(600);
        const end = carried();
        const line = `${kit} ${arm} #${rep}: ${outcome}; pillar used cobblestone ${used(was, afterPillar, "cobblestone")}, blackstone ${used(was, afterPillar, "blackstone")}, netherrack ${used(was, afterPillar, "netherrack")}; the tower used cobblestone ${used(afterPillar, end, "cobblestone")}, blackstone ${used(afterPillar, end, "blackstone")}, netherrack ${used(afterPillar, end, "netherrack")}; cobblestone ${was.cobblestone ?? 0} -> ${end.cobblestone ?? 0}; at y +${(bot.entity.position.y - NB.y).toFixed(1)}`;
        results.push(line);
        t.diagnostic(line);
        // The fix keeps the cobblestone where the rule holds (not with the iron reserve in full).
        if (arm === "fix" && kit !== "iron") assert.equal(end.cobblestone ?? 0, was.cobblestone ?? 0, line);
      });
    }
  }
}
