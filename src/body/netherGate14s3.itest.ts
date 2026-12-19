// Round 14s3 on the server (docs/phases/14s3.md): the Nether's gate asks for the iron reserve (netherKit.ts netherKitCheck,
// ironReserveKnobs.gate; off: the line). z14j-s1 (line a1f6ae18, server 1) went in at 70.0 min with no iron of any kind.
// The kit: z14j-s1's at its way in (the iron set worn, an iron sword, 2 shields, a stone pickaxe, 2 boats, food, a flint
// and steel, a water bucket, cobblestone, wood; no iron), a lit nether portal by the bot. Cases (GATE14S3, both by default):
//   gate  in the arena: mc.enterPortal() as the model calls it: the line goes in; the fix is refused (missing_kit, the iron's
//         words) and stays in the overworld; then the same with 8 iron ingots given (14s4: ingots only): in.
//   mine  in built rock at y 16 (x 15600, z 15000; 4 veins of 5 iron ore along the way east), the portal in a room carved at
//         the tunnel's start: a program as the model reads the refusal: mc.enterPortal(); on missing_kit the call its words
//         names (mc.stripMine({ want: { iron: N } }), then 14s4's mc.smelt("raw_iron", N)), back to the portal and in. The raw iron mined, the seconds, in or not.
// One MEASURE line a rep; GATE14S3_REPS (default 2) reps of each arm, line and fix in turn.
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "14s3 gate" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherGate14s3.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { iron1Knobs, ironReserveKnobs } from "./ironReserve";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStripMine } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

// 16b: pinned on the line's 8 and its words ("for new pickaxes"; ironReserveKnobs.sword off), the reserve 14s3 and 14s4 measured
// with; the 10 naming the sword is ironReserve16b.test.ts's.
ironReserveKnobs.sword = false;
// iron1: the gate's iron is gone (iron1Knobs.noGate, the owner's word of 2026-12-16); this file pins 14s3's gate, so iron1's
// knobs are off here (its gate with no iron and its top-up are iron1.itest.ts's).
Object.assign(iron1Knobs, { more: false, topUp: false, noGate: false });

const ONLY = (process.env.GATE14S3 ?? "gate,mine").split(",").filter(Boolean);
const REPS = Number(process.env.GATE14S3_REPS ?? 2);
const B = { x: 15600, y: 0, z: 15000 };

let arena: Arena;
const h = arenaHelpers(() => arena);
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function measure(c: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE gate14s3 ${c} ${arm} ${rep} ${JSON.stringify(data)}`);
}

/** Back in the overworld at the arena (a case may end in the Nether). */
async function home(): Promise<void> {
  if (!/nether/.test(String(arena.bot.game.dimension))) return;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
  await eventually(() => /overworld/.test(String(arena.bot.game.dimension)), "back in the overworld", 20000);
  await sleep(2000);
}

/** z14j-s1's kit at its way in (no iron). */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["iron_sword", 1], ["shield", 1], ["stone_pickaxe", 2], ["oak_boat", 2], ["cooked_beef", 20], ["cooked_mutton", 13], ["flint_and_steel", 1], ["water_bucket", 1], ["cobblestone", 64], ["oak_log", 10], ["stick", 4], ["crafting_table", 1], ["iron_chestplate", 1], ["coal", 21]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(arena.bot, "crafting_table") >= 1 && inventoryCount(arena.bot, "oak_log") >= 10, "the kit", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
}

/** A lit frame (nether.itest's) with its opening's lower cells at `lo` and `lo + (1, 0, 0)`, the axis x. */
async function portalAt(lo: { x: number; y: number; z: number }): Promise<void> {
  await run(`fill ${lo.x - 1} ${lo.y - 1} ${lo.z} ${lo.x + 2} ${lo.y + 3} ${lo.z} minecraft:obsidian`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:air`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:nether_portal[axis=x]`);
  await eventually(() => arena.bot.blockAt(new Vec3(lo.x, lo.y + 1, lo.z))?.name === "nether_portal", "the portal lit", 10000);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const where = (): string => String(arena.bot.game.dimension).replace(/^minecraft:/, "");

before(async () => {
  arena = await openArena("Gate14s3");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`);
});

after(async () => {
  ironReserveKnobs.gate = true;
  await home().catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`forceload remove ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`).catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await home();
  await arena.reset();
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push("line", "fix");

if (ONLY.includes("gate")) {
  arms.forEach((arm, i) => {
    test(`14s3 the gate: z14j-s1's kit with no iron, mc.enterPortal(): ${arm} (rep ${i + 1})`, { timeout: 240_000 }, async () => {
      ironReserveKnobs.gate = arm === "fix";
      await portalAt(arena.at(4, 0, 3));
      await kit();
      const first: Result = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      const firstWhere = where();
      let second: Result | null = null;
      let secondWhere = "";
      if (firstWhere === "overworld") {
        // 14s4: ingots only ("Yes, only ingots").
        await arena.cmd("give {bot} minecraft:iron_ingot 8");
        await eventually(() => inventoryCount(arena.bot, "iron_ingot") >= 8, "8 iron ingots", 8000);
        second = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
        secondWhere = where();
      }
      measure("gate", arm, i + 1, { first: { status: first.status, code: first.error?.code ?? null, where: firstWhere, words: first.error?.message?.slice(0, 400) ?? null }, withRawIron: second ? { status: second.status, code: second.error?.code ?? null, where: secondWhere } : null });
      if (arm === "line") assert.equal(firstWhere, "the_nether", JSON.stringify(first.error));
      else {
        assert.equal(first.error?.code, "missing_kit");
        assert.match(first.error?.message ?? "", /no iron ingots for new pickaxes\. Make first: 8 iron ingots for new pickaxes: mine it, mc\.stripMine\(\{ want: \{ iron: 8 \} \}\), then smelt it, mc\.smelt\("raw_iron", 8\)/);
        assert.equal(firstWhere, "overworld");
        assert.equal(secondWhere, "the_nether", JSON.stringify(second?.error));
      }
    });
  });
}

/** Built rock at y 16, a room at the tunnel's start with the portal, 4 veins of 5 iron ore east along the way. */
async function rockPlace(): Promise<{ x: number; y: number; z: number }> {
  const fill = async (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> => {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x0} ${B.y + y0} ${B.z + z0} ${B.x + x1} ${B.y + y1} ${B.z + z1} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) return;
      if (attempt > 60) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  };
  await fill(-1, 9, -1, 24, 27, 33, "minecraft:barrier");
  await fill(25, 9, -1, 49, 27, 33, "minecraft:barrier");
  await fill(0, 10, 0, 24, 26, 32, "minecraft:stone");
  await fill(25, 10, 0, 48, 26, 32, "minecraft:stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 8},z=${B.z - 2},dx=52,dy=22,dz=36]`);
  // The room: x 1..4, y 16..19, z 13..19; the portal's frame on its west wall's side, along x at z 13.
  await fill(1, 16, 14, 4, 19, 19, "minecraft:air");
  for (let k = 0; k < 4; k++) {
    const x = 8 + 4 * k;
    const s = k % 2 === 0 ? -1 : 1;
    for (const [dx, y, dz] of [[0, 16, s], [0, 17, s], [1, 17, s], [0, 17, 2 * s], [1, 16, s]] as const) await fill(x + dx, y, 16 + dz, x + dx, y, 16 + dz, "minecraft:iron_ore");
  }
  const lo = { x: B.x + 2, y: B.y + 16, z: B.z + 14 };
  return lo;
}

if (ONLY.includes("mine")) {
  arms.forEach((arm, i) => {
    test(`14s3 a bot without the reserve mines it and goes in: the refusal's own call, then mc.enterPortal(): ${arm} (rep ${i + 1})`, { timeout: 900_000 }, async () => {
      ironReserveKnobs.gate = arm === "fix";
      const lo = await rockPlace();
      await run(`tp {bot} ${B.x + 3.5} ${B.y + 16} ${B.z + 16.5} -90 0`);
      await eventually(() => Math.abs(arena.bot.entity.position.x - (B.x + 3.5)) < 0.4 && arena.bot.entity.onGround, "in the room", 20000);
      await portalAt(lo);
      await kit();
      forgetStripMine(arena.bot);
      await sleep(1500);
      const t0 = Date.now();
      const out = await arena.body.runProgram(
        `let refused = null;
         try { await mc.enterPortal(); return { refused, at: "in" }; } catch (e) { if (!String(e.message).includes("for new pickaxes")) throw e; refused = String(e.message); }
         const n = Number((refused.match(/want: \\{ iron: (\\d+) \\}/) || [])[1] || 0);
         const k = Number((refused.match(/mc\\.smelt\\("raw_iron", (\\d+)\\)/) || [])[1] || 0);
         const mined = n > 0 ? await mc.stripMine({ want: { iron: n } }) : { short: [], stoppedBecause: "none named", seconds: 0 };
         if (k > 0) await mc.smelt("raw_iron", k);
         await mc.goTo({ x: ${lo.x}, y: ${lo.y}, z: ${lo.z + 2} }, { range: 1 });
         await mc.enterPortal({ x: ${lo.x}, y: ${lo.y}, z: ${lo.z} });
         return { refused: refused.slice(0, 300), asked: n, smelted: k, short: mined.short, stopped: mined.stoppedBecause, seconds: mined.seconds };`,
        { timeoutMs: 600_000 }
      );
      const v = out.value as { refused: string | null; asked?: number; short?: string[]; stopped?: string; seconds?: number; at?: string } | undefined;
      const raw = inventoryCount(arena.bot, "raw_iron");
      const ingots = inventoryCount(arena.bot, "iron_ingot");
      measure("mine", arm, i + 1, { seconds: Math.round((Date.now() - t0) / 1000), status: out.status, error: out.error?.message?.slice(0, 200) ?? null, where: where(), refused: v?.refused ? v.refused.slice(0, 160) : null, asked: v?.asked ?? null, strip: v?.stopped ? { stopped: v.stopped, short: v.short, seconds: v.seconds } : null, smelted: (v as { smelted?: number } | undefined)?.smelted ?? null, raw_iron: raw, iron_ingot: ingots });
      assert.equal(out.status, "ok", JSON.stringify(out.error));
      assert.equal(where(), "the_nether");
      if (arm === "fix") {
        assert.ok(v?.refused, "refused first");
        assert.ok(ingots >= 8, `the reserve mined and smelted: ${ingots} iron ingots (${raw} raw left)`);
      } else assert.equal(v?.refused ?? null, null, "the line goes in at once");
    });
  });
}
