// Round 9m on the server: a pickaxe made inside the hand's own hold (docs/phases/9m.md section 12). In z9g-s6 at 88.37 min
// digDown's step, its iron pickaxe just broken, made a stone one inside its hold of the hand (descend.ts clearCell, 9f's
// pickaxeFirst); the craft's own hold waited for the step's for good: the program stood its 600 s, and the hand stayed
// held to the run's end (every meal, craft, chore after it; the death at 125.35). The same nesting could come in a walk
// inside a hold (nav.ts runGoal's making: archery's step to a spot with a line, the walk to a boat being broken).
//
// In the arena, the bot with no pickaxe (or one with a single use left), 16 cobblestone, 4 sticks and a crafting table:
//  - "digdown": on a stone block 4 high, mc.digDown 3 down;
//  - "broke": the same with a stone pickaxe of one use: it breaks at the first block, the next one needs a pickaxe;
//  - "walk": shut in stone 2 thick (a room 3 by 3), mc.goTo 6 east (the plugin digs its way out);
//  - "holdwalk": the same walk inside a hold of the hand (runGoal under hand.run, as archery's step);
//  - "mine": mc.mine of a stone block beside the feet.
// Measured: the outcome, the seconds, whether the hand is free 1 s and 5 s after, the pickaxes carried after, the
// "pickaxe_first" lines. Asserted (the fix: the tree with context.ts insideHold): the call ends within its time, the hand
// free after. The file imports nothing of the round's code but by a guarded import, so it runs on the line too; there a
// case that leaves the hand held spoils the cases after it in the same process: run one case a process
// (PHOLD9M=<case>, PHOLD9M_REPS=1).
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "9m hold" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/pickaxeHold9m.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { runGoal } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = "digdown,broke,walk,holdwalk,mine";
const ONLY = (process.env.PHOLD9M ?? ALL).split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.PHOLD9M_REPS ?? 2);
/** A call given this long, then called hung (the line's deadlock never ends). */
const HUNG_MS = 60_000;

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Hold9m");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The fix's tree: context.ts has insideHold (the line has none). */
async function isFix(): Promise<boolean> {
  return typeof ((await import("./context")) as unknown as { insideHold?: unknown }).insideHold === "function";
}

async function fill(dx0: number, dy0: number, dz0: number, dx1: number, dy1: number, dz1: number, block: string): Promise<void> {
  const a = arena.at(dx0, dy0, dz0);
  const b = arena.at(dx1, dy1, dz1);
  for (let i = 0; i < 50; i++) {
    const r = await ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) return;
    await sleep(100);
  }
}

async function kit(pickaxeUses: number | null): Promise<void> {
  const bot = arena.bot;
  for (const [item, n] of [["cobblestone", 16], ["stick", 4], ["crafting_table", 1]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  if (pickaxeUses !== null) {
    const max = bot.registry.itemsByName.stone_pickaxe?.maxDurability ?? 131;
    await arena.cmd(`give {bot} minecraft:stone_pickaxe[minecraft:damage=${max - pickaxeUses}]`);
  }
  await eventually(() => bot.inventory.items().some((i) => i.name === "crafting_table") && bot.inventory.items().some((i) => i.name === "stick") && (pickaxeUses === null || bot.inventory.items().some((i) => i.name === "stone_pickaxe")), "the kit", 10000);
  const pick = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (pick) await bot.equip(pick, "hand");
}

const pickaxes = (): string[] => arena.bot.inventory.items().filter((i) => i.name.endsWith("_pickaxe")).map((i) => i.name);

interface Outcome {
  outcome: string;
  seconds: number;
  hung: boolean;
  freeAfter1: boolean;
  freeAfter5: boolean;
  pickaxes: string[];
  lines: string[];
  moved: number;
}

async function measure(label: string, t: { diagnostic(s: string): void }, call: () => Promise<string>): Promise<Outcome> {
  const bot = arena.bot;
  const lines: string[] = [];
  const onLine = (what: unknown): void => void lines.push(String(what).slice(0, 300));
  bot.on("pickaxe_first" as never, onLine as never);
  const from = bot.entity.position.clone();
  const t0 = Date.now();
  let hung = false;
  let outcome: string;
  try {
    outcome = await Promise.race([call(), sleep(HUNG_MS).then(() => ((hung = true), `HUNG: not ended in ${HUNG_MS / 1000} s`))]);
  } catch (error) {
    outcome = `threw ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`;
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  await sleep(1000);
  const freeAfter1 = !arena.body.hand.locked;
  await sleep(4000);
  const freeAfter5 = !arena.body.hand.locked;
  bot.removeListener("pickaxe_first" as never, onLine as never);
  const o = { outcome, seconds, hung, freeAfter1, freeAfter5, pickaxes: pickaxes(), lines, moved: Math.round(bot.entity.position.distanceTo(from) * 10) / 10 };
  t.diagnostic(`${label}: ${o.outcome.slice(0, 400)}; ${o.seconds} s; the hand ${o.freeAfter1 ? "free" : "HELD"} 1 s after, ${o.freeAfter5 ? "free" : "HELD"} 5 s after; pickaxes ${o.pickaxes.join(", ") || "none"}; moved ${o.moved}; lines ${o.lines.join(" | ") || "none"}`);
  return o;
}

async function program(code: string, ms: number): Promise<string> {
  const r = await arena.body.runProgram(code, { timeoutMs: ms });
  const err = r.error as { code?: string; message?: string } | undefined;
  return `${r.status}${err ? ` ${err.code}: ${String(err.message).slice(0, 300)}` : ""}${r.value !== undefined ? ` -> ${JSON.stringify(r.value).slice(0, 200)}` : ""}`;
}

/** The bot on a stone block 4 high (x and z -4..4), standing on its top. */
async function onStone(): Promise<void> {
  await fill(-4, 0, -4, 4, 3, 4, "minecraft:stone");
  const p = arena.at(0, 4, 0);
  await arena.cmd(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.y - p.y) < 0.1 && arena.bot.entity.onGround && arena.bot.blockAt(arena.bot.entity.position.offset(0, -1, 0))?.name === "stone", "the bot on the stone", 10000);
}

/**
 * The bot shut in stone 2 thick: a room 3 by 3, 2 high, west of the floor's middle, the bot at its east side (room for the
 * table a pickaxe's making sets down: in a cell alone the making is refused, "no spot beside the bot ... that leaves the
 * way open").
 */
async function shutIn(): Promise<void> {
  await fill(-4, 0, -3, 2, 3, 3, "minecraft:stone");
  await fill(-2, 0, -1, 0, 1, 1, "minecraft:air");
  const p = arena.at(0, 0, 0);
  await arena.cmd(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(arena.bot.entity.position.floored().offset(0.5, 0, 0.5)) < 0.3 && arena.bot.entity.onGround && arena.bot.blockAt(arena.bot.entity.position.offset(1, 0, 0))?.name === "stone", "the bot shut in", 10000);
}

describe("a pickaxe made inside the hand's own hold (9m, z9g-s6's digDown at 88.37)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`digdown #${rep}: no pickaxe, mc.digDown 3 down through stone`, { skip: !ONLY.includes("digdown"), timeout: 200_000 }, async (t) => {
      await arena.reset();
      await kit(null);
      await onStone();
      const y = Math.floor(arena.bot.entity.position.y);
      const o = await measure(`DIGDOWN #${rep}`, t, () => program(`return await mc.digDown(${y - 3}, {maxSteps: 3});`, 50000));
      if (await isFix()) {
        assert.ok(!o.hung && o.freeAfter1 && o.freeAfter5, "ended, the hand free after");
        assert.ok(o.pickaxes.length > 0 && /^ok/.test(o.outcome), `a pickaxe made and the stair dug: ${o.outcome}`);
      }
    });

    test(`broke #${rep}: a stone pickaxe of one use, mc.digDown 3 down: it breaks at the first block`, { skip: !ONLY.includes("broke"), timeout: 200_000 }, async (t) => {
      await arena.reset();
      await kit(1);
      await onStone();
      const y = Math.floor(arena.bot.entity.position.y);
      const o = await measure(`BROKE #${rep}`, t, () => program(`return await mc.digDown(${y - 3}, {maxSteps: 3});`, 50000));
      if (await isFix()) {
        assert.ok(!o.hung && o.freeAfter1 && o.freeAfter5, "ended, the hand free after");
        assert.ok(o.pickaxes.length > 0 && /^ok/.test(o.outcome), `a new pickaxe made and the stair dug: ${o.outcome}`);
      }
    });

    test(`walk #${rep}: shut in stone with no pickaxe, mc.goTo 6 east`, { skip: !ONLY.includes("walk"), timeout: 200_000 }, async (t) => {
      await arena.reset();
      await kit(null);
      await shutIn();
      const g = arena.at(6, 0, 0);
      const o = await measure(`WALK #${rep}`, t, () => program(`return await mc.goTo({x: ${g.x}, y: ${g.y}, z: ${g.z}}, {range: 1, timeoutMs: 45000});`, 50000));
      if (await isFix()) assert.ok(!o.hung && o.freeAfter1 && o.freeAfter5, "ended, the hand free after");
    });

    test(`holdwalk #${rep}: the same walk inside a hold of the hand (as archery's step)`, { skip: !ONLY.includes("holdwalk"), timeout: 200_000 }, async (t) => {
      await arena.reset();
      await kit(null);
      await shutIn();
      const g = arena.at(6, 0, 0);
      const o = await measure(`HOLDWALK #${rep}`, t, async () => {
        const ctx = arena.body.context(new AbortController().signal);
        try {
          await ctx.hand.run(() => runGoal(ctx, new goals.GoalNear(g.x, g.y, g.z, 1), 40000, "a walk inside a hold"));
          return "ok";
        } catch (error) {
          return `threw ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`;
        }
      });
      if (await isFix()) assert.ok(!o.hung && o.freeAfter1 && o.freeAfter5, "ended, the hand free after");
    });

    test(`mine #${rep}: no pickaxe, mc.mine of a stone block beside the feet`, { skip: !ONLY.includes("mine"), timeout: 200_000 }, async (t) => {
      await arena.reset();
      await kit(null);
      await onStone();
      const b = arena.at(1, 3, 0);
      const o = await measure(`MINE #${rep}`, t, () => program(`return await mc.mine({x: ${b.x}, y: ${b.y}, z: ${b.z}});`, 50000));
      if (await isFix()) assert.ok(!o.hung && o.freeAfter1 && o.freeAfter5 && o.pickaxes.length > 0, `ended with a pickaxe, the hand free after: ${o.outcome}`);
    });
  }
});
