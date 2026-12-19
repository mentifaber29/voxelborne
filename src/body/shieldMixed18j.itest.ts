// Round 18j on the server (docs/phases/18j.md), the owner's word on z18b-s2 (2026-12-03, relayed): vanilla's shield
// takes any planks in its six cells, mixed kinds too; the body's first shield (earlyGear.ts shieldPlan) asked for 6 of one kind.
// shieldWood.ts shieldWoodKnobs.mixed (SHIELDMIX18J_ARM "line" or "fix", default fix). In the arena: iron armour worn, an iron
// pickaxe, 4 iron ingots, a crafting table, no shield, and the planks of a case (SHIELDMIX18J names them, a comma list; all by
// default): `three` 2 oak, 2 birch and 2 warped planks (no 6 of one kind); `two` 3 oak and 4 spruce planks (7f's own case).
// The reflexes on, no program (the quiet moment), 25 s: a shield made and in the off hand, or not; the planks left.
// SHIELDMIX18J_REPS the reps (default 4). Run with:
//   SHIELDMIX18J_ARM=line npx tsx tools/coordinator/lockrun.ts 6 "18j mixed line" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/shieldMixed18j.itest.ts
import { after, before, test } from "node:test";
import { OPEN, VANILLA, setPerception } from "./perception";
import { shieldWoodKnobs } from "./shieldWood";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ARM = (process.env.SHIELDMIX18J_ARM ?? "fix").trim().toLowerCase();
const REPS = Number(process.env.SHIELDMIX18J_REPS ?? 4);
const ONLY = (process.env.SHIELDMIX18J ?? "three,two").split(",").map((s) => s.trim()).filter(Boolean);
const CASES: Record<string, Array<[string, number]>> = {
  three: [["oak_planks", 2], ["birch_planks", 2], ["warped_planks", 2]],
  two: [["oak_planks", 3], ["spruce_planks", 4]]
};
const WATCH_MS = 25_000;

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("Mixed18j");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  shieldWoodKnobs.mixed = true;
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
});

const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  return out;
};

for (const name of ONLY) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`18j a shield of mixed planks, ${name} (${ARM}) rep ${rep}`, { timeout: 120_000 }, async () => {
      const bot = arena.bot;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await arena.reset();
      await arena.cmd("clear {bot}");
      await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:air");
      await h.wearIron();
      for (const [item, n] of [["iron_pickaxe", 1], ["iron_sword", 1], ["iron_ingot", 4], ["crafting_table", 1], ["cooked_beef", 8], ...CASES[name]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
      await eventually(() => (carried().crafting_table ?? 0) >= 1 && (carried().iron_ingot ?? 0) >= 4, "the kit", 10000);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      shieldWoodKnobs.mixed = ARM !== "line";
      const lines: string[] = [];
      const t0 = Date.now();
      const onStart = (d: { name: string; why: string }): void => {
        if (d.name === "early_gear") lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} start: ${d.why.slice(0, 220)}`);
      };
      const onEnd = (d: { name: string; outcome?: string }): void => {
        if (d.name === "early_gear") lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} end: ${String(d.outcome ?? "").slice(0, 260)}`);
      };
      bot.on("reaction_start" as never, onStart as never);
      bot.on("reaction_end" as never, onEnd as never);
      arena.body.reflexes.start();
      let madeAt: number | null = null;
      try {
        while (Date.now() - t0 < WATCH_MS) {
          if (bot.inventory.slots[45]?.name === "shield") {
            madeAt = (Date.now() - t0) / 1000;
            break;
          }
          await sleep(200);
        }
      } finally {
        bot.removeListener("reaction_start" as never, onStart as never);
        bot.removeListener("reaction_end" as never, onEnd as never);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const left = Object.entries(carried()).filter(([n]) => /_planks$/.test(n)).map(([n, k]) => `${k} ${n}`).join(", ");
      console.log(`MEASURE mix18j ${ARM} ${name} ${rep} ${JSON.stringify({ shield: madeAt === null ? "none" : `${madeAt.toFixed(1)} s`, planksLeft: left, gear: lines.slice(0, 4) })}`);
    });
  }
}
