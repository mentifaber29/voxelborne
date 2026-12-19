// Server tests of round 9f (docs/phases/9f.md; the owner's word of 2026-11-24): out of pickaxes in the Nether the bot
// dug by hand (z7b-s6, line 055c1fa: from 166.3 min no pickaxe, 10 logs and later 8 warped stems carried, the fortress
// search's walks dug on by hand). A Nether-like wall across the arena (netherrack, a band of blackstone, warped stems
// beside it), the bot with no pickaxe and in turn only logs, only warped stems, only blackstone, only cobblestone,
// nothing, and z7b-s6's own wood at 166.4 min:
//   - "walk": a goTo through the wall, as the fortress search's walks dig (the plugin's own digs);
//   - "mine": mc.mine of a netherrack block of the wall;
//   - "quiet" (P9F_CASES=quiet only): in a box in the Nether, the reflexes on and no program: z7b-s6's inventory at
//     166.4 (no pickaxe, logs): what the quiet moment makes (earlyGear's spare rule).
// Measured per rep: the outcome, the seconds, the pickaxes carried after, the digs of blocks that need a pickaxe begun
// and finished with the bare hand (or another non-pickaxe), the table carried before and after, the body's lines.
// The file imports nothing of the round's code, so it runs on the line's snapshot too.
// P9F_CASES (a comma list of logs, stems, blackstone, cobblestone, nothing, z7b, quiet), P9F_ACTIONS (walk, mine),
// P9F_REPS (default 2) pick the runs. Run with: MC_SERVER=<n> tsx --test src/body/pickaxe9f.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const ONLY = (process.env.P9F_CASES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ACTIONS = (process.env.P9F_ACTIONS ?? "walk,mine").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.P9F_REPS ?? 2);
const want = (name: string): boolean => (ONLY.length === 0 ? name !== "quiet" : ONLY.includes(name));

/** What each case carries (no pickaxe in any). */
const CASES: Record<string, Array<[string, number]>> = {
  logs: [["oak_log", 3]],
  stems: [["warped_stem", 3]],
  blackstone: [["blackstone", 3], ["stick", 2], ["crafting_table", 1]],
  cobblestone: [["cobblestone", 3], ["stick", 2], ["crafting_table", 1]],
  nothing: [["netherrack", 16]],
  // z7b-s6 at 166.44 min (its state record), the wood and the blocks: no pickaxe, no stone.
  z7b: [["acacia_log", 8], ["oak_log", 2], ["crafting_table", 1], ["netherrack", 64], ["iron_sword", 1], ["cooked_porkchop", 20], ["acacia_boat", 2], ["acacia_door", 3]]
};

before(async () => {
  arena = await openArena("PickBot9f");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd(`execute in minecraft:the_nether run forceload remove ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function giveAll(items: Array<[string, number]>): Promise<void> {
  for (const [item, n] of items) {
    const had = carried()[item] ?? 0;
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => (carried()[item] ?? 0) >= had + n, `${n} ${item}`, 5000);
  }
}

const inOverworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The wall: z 3 netherrack, z 4 blackstone, z 5 netherrack, wall to wall and floor to ceiling; warped stems beside the bot. */
async function buildWall(): Promise<void> {
  const a = arena.at.bind(arena);
  const fill = async (lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> => {
    const r = await inOverworld(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    assert.match(r, /^Successfully filled|^No blocks were filled/, r);
  };
  await fill(a(-12, 0, 3), a(12, 8, 3), "netherrack");
  await fill(a(-12, 0, 4), a(12, 8, 4), "blackstone");
  await fill(a(-12, 0, 5), a(12, 8, 5), "netherrack");
  await inOverworld(`setblock ${a(-3, 0, -2).x} ${a(-3, 0, -2).y} ${a(-3, 0, -2).z} minecraft:warped_stem`);
  await inOverworld(`setblock ${a(3, 0, -2).x} ${a(3, 0, -2).y} ${a(3, 0, -2).z} minecraft:warped_stem`);
  const probe = a(0, 1, 4);
  await eventually(() => arena.bot.blockAt(new Vec3(probe.x, probe.y, probe.z))?.name === "blackstone", "the wall seen", 8000);
}

/** Whether only a pickaxe makes the block drop (the registry's harvest tools are pickaxes). */
function needsPickaxe(bot: Bot, block: { harvestTools?: Record<string, boolean> } | null | undefined): boolean {
  const tools = block?.harvestTools;
  return !!tools && Object.keys(tools).some((id) => bot.registry.items[Number(id)]?.name.endsWith("_pickaxe"));
}

interface DigRecord {
  name: string;
  held: string;
  done: boolean;
}

/** Records each dig the bot begins: the block, what is held, whether it finished. Returns the records and the undo. */
function watchDigs(bot: Bot): { digs: DigRecord[]; stop: () => void } {
  const raw = bot as unknown as { dig: (...a: unknown[]) => Promise<void> };
  const dig = raw.dig;
  const digs: DigRecord[] = [];
  raw.dig = (...a: unknown[]) => {
    const target = a[0] as { name?: string; harvestTools?: Record<string, boolean> } | undefined;
    const rec: DigRecord & { needs: boolean } = { name: target?.name ?? "?", held: bot.heldItem?.name ?? "hand", done: false, needs: needsPickaxe(bot, target) };
    if (rec.needs) digs.push(rec);
    return dig.apply(bot, a).then((v) => {
      // The held item when the dig ends: the pathfinder equips before it digs.
      rec.held = bot.heldItem?.name ?? rec.held;
      rec.done = true;
      return v;
    });
  };
  return {
    digs,
    stop: () => {
      raw.dig = dig;
    }
  };
}

const pickaxesOf = (c: Record<string, number>): string => Object.entries(c).filter(([n]) => n.endsWith("_pickaxe")).map(([n, k]) => `${n}${k > 1 ? ` x${k}` : ""}`).join(", ") || "none";

const results: string[] = [];
after(() => {
  for (const r of results) console.log(r);
});

for (const [name, items] of Object.entries(CASES)) {
  if (!want(name)) continue;
  for (const action of ACTIONS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${name}/${action} #${rep}: no pickaxe, ${items.map(([i, n]) => `${n} ${i}`).join(", ")}`, async (t) => {
        const bot = arena.bot;
        await buildWall();
        await giveAll(items);
        await sleep(600);
        const before = carried();
        const cursor = arena.body.events.cursor();
        const lines: string[] = [];
        const onLine = (what: unknown): void => {
          lines.push(String(what));
        };
        bot.on("pickaxe_first" as never, onLine as never);
        const watch = watchDigs(bot);
        const api = arena.body.api();
        const t0 = Date.now();
        let outcome = "ok";
        try {
          if (action === "walk") {
            const goal = arena.at(0, 0, 8);
            await api.goTo(goal, { range: 1, timeoutMs: 90000 });
          } else {
            const target = arena.at(0, 0, 3);
            const r = await api.mine(target);
            outcome = `ok: ${JSON.stringify(r.collected)}`;
          }
        } catch (error) {
          outcome = `error: ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`;
        } finally {
          watch.stop();
          bot.removeListener("pickaxe_first" as never, onLine as never);
        }
        const seconds = (Date.now() - t0) / 1000;
        await sleep(800);
        const after = carried();
        const handBegun = watch.digs.filter((d) => !d.held.endsWith("_pickaxe")).length;
        const handDone = watch.digs.filter((d) => d.done && !d.held.endsWith("_pickaxe")).length;
        const pickDone = watch.digs.filter((d) => d.done && d.held.endsWith("_pickaxe")).length;
        const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && /pickaxe|station/.test(e.name) ? [`${e.name}: ${e.detail}`.slice(0, 400)] : []));
        const p = bot.entity.position;
        const line = `${name}/${action} #${rep}: ${outcome.slice(0, 160)}; ${seconds.toFixed(1)} s; at z ${(p.z - arena.origin.z).toFixed(1)}; pickaxes after: ${pickaxesOf(after)}; pickaxe-blocks dug ${watch.digs.filter((d) => d.done).length} (by pickaxe ${pickDone}, by hand ${handDone} of ${handBegun} begun); table ${before.crafting_table ?? 0} -> ${after.crafting_table ?? 0}`;
        results.push(line);
        t.diagnostic(`${line}\n  lines: ${lines.join(" | ") || "none"}\n  events: ${events.join(" | ") || "none"}`);
        // The walk reaches the far side in every case (by hand at worst).
        if (action === "walk") assert.ok(/^ok/.test(outcome) || /no pickaxe/.test(outcome), outcome);
      });
    }
  }
}

// ---- the stone kept for the next pickaxes: mc.pillar and the plugin's own tower (P9F_CASES=tower only) ----

if (ONLY.includes("tower")) {
  const KITS: Array<[string, Array<[string, number]>]> = [
    ["11 cobblestone, netherrack", [["cobblestone", 11], ["netherrack", 32], ["iron_pickaxe", 1]]],
    ["20 cobblestone, netherrack", [["cobblestone", 20], ["netherrack", 32], ["iron_pickaxe", 1]]],
    ["11 cobblestone only", [["cobblestone", 11], ["iron_pickaxe", 1]]]
  ];
  for (const [kit, items] of KITS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`tower #${rep}: ${kit}: pillar(3), then the plugin's tower 3 more`, async (t) => {
        const bot = arena.bot;
        await giveAll(items);
        await sleep(600);
        const api = arena.body.api();
        const was = carried();
        let outcome = "ok";
        let afterPillar: Record<string, number> = {};
        try {
          await api.pillar(3);
          afterPillar = carried();
          await api.goTo({ x: arena.origin.x, y: arena.origin.y + 6, z: arena.origin.z }, { range: 0, timeoutMs: 30000 });
        } catch (error) {
          outcome = `error: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
        }
        await sleep(600);
        const after = carried();
        const used = (from: Record<string, number>, to: Record<string, number>, n: string): number => (from[n] ?? 0) - (to[n] ?? 0);
        const line = `tower #${rep}: ${kit}: ${outcome}; pillar used cobblestone ${used(was, afterPillar, "cobblestone")}, netherrack ${used(was, afterPillar, "netherrack")}; the tower used cobblestone ${used(afterPillar, after, "cobblestone")}, netherrack ${used(afterPillar, after, "netherrack")}; at y +${(bot.entity.position.y - arena.origin.y).toFixed(1)}`;
        results.push(line);
        t.diagnostic(line);
      });
    }
  }
}

// ---- the quiet moment in the Nether (earlyGear's spare rule with wood) ----

/** A sealed box in the Nether's sky, its floor netherrack. */
const NB = { x: 8200, y: 110, z: 8200 };

if (ONLY.includes("quiet")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`quiet #${rep}: in the Nether, no pickaxe, z7b-s6's wood: what the quiet moment makes`, async (t) => {
      const bot = arena.bot;
      const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
      await nether(`forceload add ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`);
      for (let i = 0; i < 50; i++) {
        const r = await nether(`fill ${NB.x - 5} ${NB.y - 2} ${NB.z - 5} ${NB.x + 5} ${NB.y + 5} ${NB.z + 5} minecraft:barrier outline`);
        if (/^Successfully filled|^No blocks were filled/.test(r)) break;
        await sleep(200);
      }
      await nether(`fill ${NB.x - 4} ${NB.y} ${NB.z - 4} ${NB.x + 4} ${NB.y + 4} ${NB.z + 4} minecraft:air`);
      await nether(`fill ${NB.x - 4} ${NB.y - 1} ${NB.z - 4} ${NB.x + 4} ${NB.y - 1} ${NB.z + 4} minecraft:netherrack`);
      await nether(`kill @e[type=!minecraft:player,x=${NB.x - 6},y=${NB.y - 3},z=${NB.z - 6},dx=12,dy=10,dz=12]`);
      await nether(`tp {bot} ${NB.x + 0.5} ${NB.y} ${NB.z + 0.5}`);
      await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(NB.x + 0.5, NB.y, NB.z + 0.5)) < 1 && bot.entity.onGround, "in the Nether box", 30000);
      await giveAll(CASES.z7b);
      await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
      await sleep(1000);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const t0 = Date.now();
      try {
        await eventually(() => Object.keys(carried()).some((n) => n.endsWith("_pickaxe")), "a pickaxe", 40000).catch(() => undefined);
        // The reaction's end: the table dug back (a cut reaction leaves it standing).
        await eventually(() => (carried().crafting_table ?? 0) >= 1, "the table back", 15000).catch(() => undefined);
        await sleep(1500);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const after = carried();
      const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 400)] : []));
      const line = `quiet #${rep}: pickaxes after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${pickaxesOf(after)}; acacia_log ${after.acacia_log ?? 0}, oak_log ${after.oak_log ?? 0}, stick ${after.stick ?? 0}, crafting_table ${after.crafting_table ?? 0}`;
      results.push(line);
      t.diagnostic(`${line}\n  events: ${events.join(" | ") || "none"}`);
    });
  }
}
