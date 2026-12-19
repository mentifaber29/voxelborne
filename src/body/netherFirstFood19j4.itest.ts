// Round 19j4 on the server (docs/phases/19j4.md), the owner's word of 2026-12-04 on 19j3's open point 3 (question
// 72): the record of the first way into the Nether (19j3: BRAIN_MEMORY_DIR/<host>-<port>/nether.<bot>.json) counted only in the
// world whose advancements say the bot was in ("We Need to Go Deeper", src/body/netherFirstFood.ts; firstNetherFoodKnobs.world,
// off: the line, 19j3's record whatever the world). 19j3's restart drill (netherFirstFood19j3.itest.ts):
//   other    a second world on the same server, as far as a test can make one without touching a saved world: after the first
//            way in (40 meals, mc.enterPortal; the record written, the advancement granted by the server) the bot's advancement
//            is revoked (`advancement revoke`), so at its next join the server's list is a new world's for the Nether: not got.
//            The same memory directory's record is handed over (as loop.ts does) and the bot goes to the portal with the full set
//            and 16 meals: the line reads the record (16, into the Nether), the fix counts it as none (40, missing_kit).
//   same     the same world after a restart (no revoke): 16 in both arms, into the Nether.
//   connect  the agent's own way of joining (eval/runner.ts connectBot): the world's word is known at "spawn" (the join's list
//            came before it), so the record is judged from a task's start on.
// One MEASURE line a rep; FOOD19J4_REPS (default 2) reps of each arm, line and fix in turn (FOOD19J4_ARMS: the arms; FOOD19J4: the cases).
// Run with: MC_SERVER=5 npx tsx tools/coordinator/lockrun.ts 5 "19j4 world" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherFirstFood19j4.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { Vec3 } from "vec3";
import { brainBody } from "../brain/brainBody";
import { netherRecordOf } from "../brain/memory/netherRecord";
import { TaskStore } from "../brain/tasks/store";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { ENTER_THE_NETHER, firstNetherFoodKnobs, netherFoodGateOf, netherWorldWordOf } from "./netherFirstFood";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.FOOD19J4 ?? "other,same,connect").split(",").filter(Boolean);
const REPS = Number(process.env.FOOD19J4_REPS ?? 2);
/** The arms run (FOOD19J4_ARMS=fix: the fix's alone). */
const ARMS = (process.env.FOOD19J4_ARMS ?? "line,fix").split(",").filter(Boolean);
const NAME = "Food19j4";
const WORLD = "itest-19j4";

let open: Arena | null = null;

function measure(c: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE food19j4 ${c} ${arm} ${rep} ${JSON.stringify(data)}`);
}

const where = (a: Arena): string => String(a.bot.game.dimension).replace(/^minecraft:/, "");

/** Back in the overworld at the arena (a case may end in the Nether). */
async function home(a: Arena): Promise<void> {
  if (!/nether/.test(String(a.bot.game.dimension))) return;
  await a.cmd(`execute in minecraft:overworld run tp {bot} ${a.origin.x + 0.5} ${a.origin.y} ${a.origin.z + 0.5}`);
  await eventually(() => /overworld/.test(String(a.bot.game.dimension)), "back in the overworld", 20000);
  await sleep(2000);
}

/** A process's bot: a new bot object of the same name (openArena joins anew, watched from its creation), the End run's mode on. */
async function join(): Promise<Arena> {
  const a = await openArena(NAME);
  open = a;
  await a.cmd("gamerule spawn_mobs false");
  setEndRun(a.bot, true);
  await eventually(() => netherWorldWordOf(a.bot) !== "unknown", "the world's advancements (the join's list)", 10000);
  return a;
}

/** The process ends: home first, so the next one joins in the overworld. */
async function leave(a: Arena): Promise<void> {
  await home(a).catch(() => undefined);
  await a.reset().catch(() => undefined);
  await a.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await a.close();
  open = null;
  await sleep(1500);
}

/** The full set with `meals` cooked beef (19j2's and 19j3's itest kit). */
async function kit(a: Arena, meals: number): Promise<void> {
  await a.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await a.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await a.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["iron_sword", 1], ["shield", 2], ["stone_pickaxe", 2], ["oak_boat", 2], ["cooked_beef", meals], ["flint_and_steel", 1], ["water_bucket", 1], ["cobblestone", 64], ["oak_log", 10], ["stick", 4], ["crafting_table", 1], ["coal", 21], ["iron_ingot", 12]] as const) {
    await a.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(a.bot, "iron_ingot") >= 12 && inventoryCount(a.bot, "cooked_beef") >= meals, "the kit", 10000);
}

/** A lit frame with its opening's lower cells at `lo` and `lo + (1, 0, 0)`, the axis x (19j2's itest). */
async function portalAt(a: Arena, lo: { x: number; y: number; z: number }): Promise<void> {
  const run = (c: string): Promise<string> => a.cmd(`execute in minecraft:overworld run ${c}`);
  await run(`fill ${lo.x - 1} ${lo.y - 1} ${lo.z} ${lo.x + 2} ${lo.y + 3} ${lo.z} minecraft:obsidian`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:air`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:nether_portal[axis=x]`);
  await eventually(() => a.bot.blockAt(new Vec3(lo.x, lo.y + 1, lo.z))?.name === "nether_portal", "the portal lit", 10000);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const said = (r: Result): Record<string, unknown> => ({ status: r.status, code: r.error?.code ?? null, words: r.error?.message?.slice(0, 400) ?? null });

/** To the portal with `meals` and mc.enterPortal() as the model calls it: the gate read before, where it ended. */
async function wayIn(a: Arena, meals: number): Promise<Record<string, unknown>> {
  const lo = a.at(4, 0, 3);
  await portalAt(a, lo);
  await kit(a, meals);
  const gate = netherFoodGateOf(a.bot);
  const r = await a.body.runProgram("return await mc.enterPortal();", { timeoutMs: 90000 });
  return { gate, ...said(r), where: where(a) };
}

after(async () => {
  firstNetherFoodKnobs.world = true;
  if (open) await leave(open).catch(() => undefined);
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push(...ARMS);

for (const c of ["other", "same"] as const) {
  if (!ONLY.includes(c)) continue;
  arms.forEach((arm, i) => {
    const rep = Math.floor(i / ARMS.length) + 1;
    test(`19j4 a restart in ${c === "other" ? "a second world on the same server" : "the same world"}: the record of the first way in: ${arm} (rep ${rep})`, { timeout: 420_000 }, async () => {
      firstNetherFoodKnobs.world = arm === "fix";
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-19j4-"));
      const recordOf = () => netherRecordOf(TaskStore.open(root, WORLD, NAME));
      // The first process: the record handed over at the task's start, the first way in with 40 meals.
      const first = await join();
      const firstWord = netherWorldWordOf(first.bot);
      brainBody(first.body).keepNetherRecord?.(recordOf());
      const firstIn = await wayIn(first, 40);
      const written = fs.existsSync(recordOf()!.file);
      await eventually(() => netherWorldWordOf(first.bot) === "in", "the server's advancement at the first way in", 10000).catch(() => undefined);
      const granted = netherWorldWordOf(first.bot);
      let revoked: string | null = null;
      if (c === "other") {
        // The second world: the bot's player there has never been in the Nether.
        await home(first);
        revoked = await first.cmd(`advancement revoke {bot} only ${ENTER_THE_NETHER}`);
        await eventually(() => netherWorldWordOf(first.bot) === "out", "the revoke's packet", 10000);
      }
      await leave(first);
      // The restart: a new bot object of the same name, the record of the same memory directory, the full set with 16 meals.
      const again = await join();
      const word = netherWorldWordOf(again.bot);
      brainBody(again.body).keepNetherRecord?.(recordOf());
      const later = await wayIn(again, 16);
      await leave(again);
      measure(c, arm, rep, { firstWord, firstIn, written, granted, revoked, word, later });
      assert.equal(firstIn.where, "the_nether", JSON.stringify(firstIn));
      assert.equal(written, true);
      assert.equal(granted, "in", "the server grants the advancement at the first way in");
      assert.equal(word, c === "other" ? "out" : "in");
      if (c === "other" && arm === "fix") {
        assert.equal(later.gate, 40, "the old world's record counts as none");
        assert.equal(later.code, "missing_kit", JSON.stringify(later));
        assert.match(String(later.words), /only 16 of 40 food/);
        assert.equal(later.where, "overworld");
        return;
      }
      assert.equal(later.gate, 16);
      assert.equal(later.where, "the_nether", JSON.stringify(later));
    });
  });
}

if (ONLY.includes("connect")) {
  test("19j4 the agent's join (connectBot): the world's word known at spawn", { timeout: 60_000 }, async () => {
    const config = loadEvalConfig();
    const t0 = Date.now();
    const bot = await connectBot({ ...config, botUsername: NAME });
    try {
      const atSpawn = netherWorldWordOf(bot);
      measure("connect", "fix", 1, { atSpawn, ms: Date.now() - t0 });
      assert.notEqual(atSpawn, "unknown");
    } finally {
      await disconnect(bot);
    }
  });
}
