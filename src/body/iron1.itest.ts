// Round iron1 on the server (docs/phases/iron1.md; ironReserve.ts has the owner's word of 2026-12-16 verbatim): the iron reserve
// topped up once before the lava search (ironTopUp.ts, iron1Knobs.topUp) and no iron at the Nether's gate (iron1Knobs.noGate),
// each against the line (all three iron1Knobs off). The kit: pc4-06's at its lava search (58.9 min): the iron set worn, an
// iron sword, 3 shields, an iron pickaxe and a stone one, a boat, a water bucket, a flint and steel, food, wood, 3 iron ingots.
// Cases (IRON1, all by default):
//   strip  in built rock at y 16 (x 15600, z 15000; 14s3's place: 4 veins of 5 iron ore east along the way, real ground under
//          y 9), the bot in the room at the tunnel's start facing east: mc.stripMine({ want: { lava: true }, maxSeconds: 30 }).
//          The line: the lava's stair at once, the 3 ingots stay. The fix: the reserve's 7 more mined first at y 16 (the event
//          iron_reserve), then the lava's stair for its 30 s.
//   dig    the same place: mc.digDown(-54), as pc4-04 and pc4-06 began their lava search. The line: down at once. The fix: the
//          top-up first, then the stair on down from where it left the bot.
//   gate   in the arena, a lit portal, the kit with no iron: mc.enterPortal(). The line (14s3's gate) refuses (missing_kit,
//          the iron's words) and stays; the fix goes in.
// iron1b: the top-up only in an End run (bowLock.ts isEndRun): strip and dig run as one (setEndRun), and strip has a third arm,
// "ordinary", with the fix's knobs and no End run: no top-up.
// One MEASURE line a rep (the seconds, the iron before and after, the y at the end, the event's words); IRON1_REPS (default 1)
// reps of each arm, line and fix in turn.
// Run with: npm run test:file -- src/body/iron1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { iron1Knobs } from "./ironReserve";
import { forgetTopUp } from "./ironTopUp";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStripMine } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.IRON1 ?? "strip,dig,gate").split(",").filter(Boolean);
const REPS = Number(process.env.IRON1_REPS ?? 1);
const B = { x: 15600, y: 0, z: 15000 };

let arena: Arena;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function measure(c: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE iron1 ${c} ${arm} ${rep} ${JSON.stringify(data)}`);
}

function arm(fix: boolean): void {
  Object.assign(iron1Knobs, { more: fix, topUp: fix, noGate: fix });
}

/** Back in the overworld at the arena (the gate's fix ends in the Nether). */
async function home(): Promise<void> {
  if (!/nether/.test(String(arena.bot.game.dimension))) return;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
  await eventually(() => /overworld/.test(String(arena.bot.game.dimension)), "back in the overworld", 20000);
  await sleep(2000);
}

/** pc4-06's kit at its lava search (58.9 min); `ingots` iron ingots. */
async function kit(ingots: number): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const items: Array<readonly [string, number]> = [["iron_pickaxe", 1], ["iron_sword", 1], ["shield", 2], ["stone_pickaxe", 1], ["oak_boat", 1], ["cooked_beef", 18], ["cooked_chicken", 15], ["flint_and_steel", 1], ["water_bucket", 1], ["cobblestone", 64], ["birch_log", 24], ["stick", 2], ["coal", 11], ["crafting_table", 1]];
  if (ingots > 0) items.push(["iron_ingot", ingots]);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(arena.bot, "crafting_table") >= 1 && inventoryCount(arena.bot, "birch_log") >= 24 && inventoryCount(arena.bot, "iron_ingot") >= ingots, "the kit", 10000);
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

const where = (): string => String(arena.bot.game.dimension).replace(/^minecraft:/, "");
const ironNow = (): number => inventoryCount(arena.bot, "iron_ingot") + inventoryCount(arena.bot, "raw_iron") + inventoryCount(arena.bot, "iron_ore") + inventoryCount(arena.bot, "deepslate_iron_ore");

/**
 * 14s3's built rock at y 10 to 26 with barrier walls and roof, its floor stone (real ground under y 9), the room at the tunnel's
 * start (x 1..4, y 16..19, z 14..19), 4 veins of 5 iron ore east along the way; the bot in the room facing east.
 */
async function rockPlace(): Promise<void> {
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
  await fill(0, 9, 0, 24, 26, 32, "minecraft:stone");
  await fill(25, 9, 0, 48, 26, 32, "minecraft:stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 8},z=${B.z - 2},dx=52,dy=22,dz=36]`);
  await fill(1, 16, 14, 4, 19, 19, "minecraft:air");
  for (let k = 0; k < 4; k++) {
    const x = 8 + 4 * k;
    const s = k % 2 === 0 ? -1 : 1;
    for (const [dx, y, dz] of [[0, 16, s], [0, 17, s], [1, 17, s], [0, 17, 2 * s], [1, 16, s]] as const) await fill(x + dx, y, 16 + dz, x + dx, y, 16 + dz, "minecraft:iron_ore");
  }
  await run(`tp {bot} ${B.x + 3.5} ${B.y + 16} ${B.z + 16.5} -90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (B.x + 3.5)) < 0.4 && arena.bot.entity.onGround, "in the room", 20000);
}

before(async () => {
  arena = await openArena("Iron1");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`);
});

after(async () => {
  arm(true);
  if (arena) setEndRun(arena.bot, false);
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
  forgetTopUp(arena.bot);
  forgetStripMine(arena.bot);
  // iron1b: no End run unless a case sets it (the gate's food asks 40 meals on an End run's first way in, 19j).
  setEndRun(arena.bot, false);
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push("line", "fix");

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const toppedUp = (out: Result): string | null => {
  const e = out.events.find((x) => (x as { type: string; name?: string }).type === "reflex" && (x as { name?: string }).name === "iron_reserve") as { detail?: string } | undefined;
  return e?.detail ?? null;
};

for (const c of ["strip", "dig"] as const) {
  if (!ONLY.includes(c)) continue;
  // iron1b (the owner's word of 2026-12-16): the top-up only in an End run. Line and fix run as an End run (pc4's runs were
  // z1-complete-minecraft, a run for the dragon); the strip case has a third arm, "ordinary": the fix's knobs and no End run.
  const caseArms = c === "strip" ? [...arms, "ordinary"] : arms;
  caseArms.forEach((a, k) => {
    const i = a === "ordinary" ? 0 : k;
    test(`iron1 the lava search's first call with 3 ingots (pc4-06): ${c === "strip" ? "mc.stripMine({ want: { lava: true } })" : "mc.digDown(-54)"}: ${a} (rep ${Math.floor(i / 2) + 1})`, { timeout: 900_000 }, async () => {
      arm(a !== "line");
      setEndRun(arena.bot, a !== "ordinary");
      await rockPlace();
      await kit(3);
      await sleep(1500);
      const before = ironNow();
      const t0 = Date.now();
      const code = c === "strip" ? "const r = await mc.stripMine({ want: { lava: true }, maxSeconds: 30 }); return { stopped: r.stoppedBecause, level: r.tunnel?.level ?? null };" : "const r = await mc.digDown(-54); return r;";
      const out = await arena.body.runProgram(code, { timeoutMs: c === "strip" ? 420_000 : 600_000 });
      const words = toppedUp(out);
      const after = ironNow();
      const y = Math.floor(arena.bot.entity.position.y);
      measure(c, a, Math.floor(i / 2) + 1, { seconds: Math.round((Date.now() - t0) / 1000), status: out.status, error: out.error?.message?.slice(0, 200) ?? null, before, after, raw_iron: inventoryCount(arena.bot, "raw_iron"), iron_ingot: inventoryCount(arena.bot, "iron_ingot"), y, value: JSON.stringify(out.value ?? null).slice(0, 200), event: words ? words.slice(0, 400) : null });
      assert.equal(where(), "overworld");
      if (a === "line" || a === "ordinary") {
        assert.equal(words, null, a === "line" ? "the line tops nothing up" : "no End run: no top-up (iron1b)");
        assert.equal(after, before, "no iron mined");
      } else {
        assert.ok(words, `the event iron_reserve: ${JSON.stringify(out.events.slice(-6)).slice(0, 600)}`);
        assert.ok(after >= 10, `the reserve's 10 carried: ${after}`);
        assert.match(words, /^before the lava search \(mc\.(stripMine|digDown)\), once in the run: 3 iron carried/);
        // The call went on after the top-up: the stair began down from y 16.
        if (c === "dig") assert.ok(y < 16, `the stair on down after the top-up: y ${y}`);
      }
    });
  });
}

if (ONLY.includes("gate")) {
  arms.forEach((a, i) => {
    test(`iron1 the gate with no iron (pc4-06 at its portal: 0 ingots), mc.enterPortal(): ${a} (rep ${Math.floor(i / 2) + 1})`, { timeout: 240_000 }, async () => {
      arm(a === "fix");
      await portalAt(arena.at(4, 0, 3));
      await kit(0);
      const out = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60_000 });
      const w = where();
      measure("gate", a, Math.floor(i / 2) + 1, { status: out.status, code: out.error?.code ?? null, where: w, words: out.error?.message?.slice(0, 400) ?? null });
      if (a === "line") {
        assert.equal(out.error?.code, "missing_kit");
        assert.match(out.error?.message ?? "", /no iron ingots for new pickaxes and a sword/);
        assert.equal(w, "overworld");
      } else assert.equal(w, "the_nether", JSON.stringify(out.error));
    });
  });
}
