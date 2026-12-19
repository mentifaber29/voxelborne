// Round 20d3 on the server (docs/phases/20d3.md, tableKit.ts round, blocks.ts MineOptions.spare): the table fetch's dig breaks no
// obsidian in the way (the owner's 109). In 15a's drill (netherGold15a.itest.ts hbroken, GOLD20D3_ARMS) the fix's walk round
// always reached a stand in sight, so the guard below it was never met there; here it is met on its own: the sky arena, a
// crafting table 3 east of the bot with obsidian between (2 east, at the feet and the head: the table's two faces that face the
// eyes hidden), the table within reach. `mine` of the table as the fetch's dig calls it (cook.ts digBack: allowNoDrop false),
// with the fetch's `spare` (TABLE_FETCH_SPARED: the fix) or without (the line), an iron pickaxe in hand. Line: the dig goes at
// the obsidian (cut after 3 s); fix: cannot_dig, "... which is not broken for it", the obsidian whole, the table standing.
// TABLE20D3_REPS (default 2).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "20d3 spare" --limit 20 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableFetch20d3.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { mine } from "./blocks";
import { ActionError } from "./errors";
import { TABLE_FETCH_SPARED } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const REPS = Math.max(1, Number(process.env.TABLE20D3_REPS ?? 2));

before(async () => {
  arena = await openArena("Spare20d3");
});

after(async () => {
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

async function lay(): Promise<{ table: Vec3; wall: Vec3[] }> {
  const t = arena.at(3, 0, 0);
  const w = [arena.at(2, 0, 0), arena.at(2, 1, 0)];
  await arena.cmd(`setblock ${t.x} ${t.y} ${t.z} minecraft:crafting_table`);
  for (const c of w) await arena.cmd(`setblock ${c.x} ${c.y} ${c.z} minecraft:obsidian`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe");
  const bot = arena.bot;
  await eventually(() => bot.blockAt(new Vec3(t.x, t.y, t.z))?.name === "crafting_table" && w.every((c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === "obsidian") && bot.inventory.items().some((i) => i.name === "iron_pickaxe"), "the table behind obsidian", 10000);
  await bot.look(-Math.PI / 2, 0, true);
  await sleep(300);
  return { table: new Vec3(t.x, t.y, t.z), wall: w.map((c) => new Vec3(c.x, c.y, c.z)) };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of rep % 2 === 1 ? ["line", "fix"] : ["fix", "line"]) {
    test(`20d3 spare ${arm} #${rep}: the fetch's dig of a table behind obsidian within reach: the line digs at the obsidian, the fix refuses it`, { timeout: 60_000 }, async (t) => {
      const bot = arena.bot;
      const { table, wall } = await lay();
      const controller = new AbortController();
      const ctx = arena.body.context(controller.signal);
      const dug: string[] = [];
      const timer = setInterval(() => {
        const d = (bot as unknown as { targetDigBlock?: { name: string } | null }).targetDigBlock;
        if (d && !dug.includes(d.name)) dug.push(d.name);
      }, 100);
      const cut = setTimeout(() => controller.abort(), 3000);
      const outcome = await mine(ctx, table, { allowNoDrop: false, ...(arm === "fix" ? { spare: TABLE_FETCH_SPARED } : {}) }).then(
        (r) => `mined ${JSON.stringify(r).slice(0, 120)}`,
        (e: unknown) => (e instanceof ActionError ? `${e.code}: ${e.message}` : `error: ${e instanceof Error ? e.message : String(e)}`)
      );
      clearTimeout(cut);
      clearInterval(timer);
      bot.stopDigging();
      await sleep(300);
      const left = wall.filter((c) => bot.blockAt(c)?.name === "obsidian").length;
      const line = `${arm} #${rep}: ${outcome.slice(0, 220)}; dug at ${dug.join(",") || "nothing"}; obsidian ${left} of 2; the table ${bot.blockAt(table)?.name}`;
      t.diagnostic(line);
      console.log(`SPARE20D3 ${line}`);
      if (arm === "fix") {
        assert.match(outcome, /^cannot_dig: .*behind obsidian at .*which is not broken for it/, line);
        assert.deepEqual(dug, [], line);
        assert.equal(left, 2, line);
        assert.equal(bot.blockAt(table)?.name, "crafting_table", line);
      } else {
        assert.ok(dug.includes("obsidian"), line);
      }
    });
  }
}
