// Round 25b2 on the server (docs/phases/25b2.md, blackstonePick.ts): a stone pickaxe of the blackstone at hand where a wooden one
// would be made in the Nether (the owner's word of 2026-12-10: "blackstone for pickaxes if he finds some, otherwise wood"). A
// sealed box in the Nether's sky (9f's quiet box), its floor netherrack, four blackstone 2 east of the bot (in reach and sight);
// the bot with no iron and no stone, z7b-s6's wood and kit (pickaxe9f.itest.ts's quiet case), the golden helmet worn.
//   - spare: a worn wooden pickaxe (5 of 59 uses), the reflexes on, no program: what the quiet moment makes (earlyGear.ts's spare
//     rule, its wood); the fix mines the blackstone with the worn one and makes a stone pickaxe, the line a wooden one;
//   - mine: no pickaxe, the reflexes off, mc.mine of a netherrack block 2 west (pickaxe_first): the fix makes the wooden one, mines
//     the blackstone with it and makes a stone one, the line the wooden one only.
// BS25B2_ARM line|fix|ab (default ab: the line in the odd reps, the fix in the even), BS25B2_REPS (default 6: 3 an arm with ab),
// BS25B2_CASES (spare,mine). One MEASURE line a rep. BS25B2_ASSERT=0 only measures.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { blackstonePickKnobs } from "./blackstonePick";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const ARM = (process.env.BS25B2_ARM ?? "ab").trim();
const REPS = Number(process.env.BS25B2_REPS ?? 6);
const CASES = (process.env.BS25B2_CASES ?? "spare,mine").split(",").map((s) => s.trim()).filter(Boolean);
const CHECK = process.env.BS25B2_ASSERT !== "0";
const KNOB = blackstonePickKnobs.on;
/** The box in the Nether's sky (9f's), its floor netherrack at NB.y - 1. */
const NB = { x: 8200, y: 110, z: 8200 };
/** The blackstone at hand: 2 east of the bot, a column of two and one each side. */
const BLACKSTONE: Array<[number, number, number]> = [[2, 0, 0], [2, 1, 0], [2, 0, 1], [2, 0, -1]];
/** The netherrack the mine case digs (2 west). */
const DIG: [number, number, number] = [-2, 0, 0];
/** z7b-s6 at 166.44 min (pickaxe9f.itest.ts's quiet kit): no pickaxe, no stone, no iron. */
const KIT: Array<[string, number]> = [["acacia_log", 8], ["oak_log", 2], ["crafting_table", 1], ["netherrack", 64], ["iron_sword", 1], ["cooked_porkchop", 20], ["acacia_boat", 2], ["acacia_door", 3]];

const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const at = (d: [number, number, number]): Vec3 => new Vec3(NB.x + d[0], NB.y + d[1], NB.z + d[2]);

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}
const pickaxesOf = (c: Record<string, number>): string => Object.entries(c).filter(([n]) => n.endsWith("_pickaxe")).map(([n, k]) => `${n}${k > 1 ? ` x${k}` : ""}`).join(", ") || "none";

before(async () => {
  arena = await openArena("Black25b2");
  await arena.cmd("difficulty easy");
});

after(async () => {
  blackstonePickKnobs.on = KNOB;
  arena?.body.reflexes.stop();
  await nether(`forceload remove ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The box laid again, the bot in it with the kit (`pickaxe`: a worn wooden one too). */
async function layBox(pickaxe: boolean): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await nether(`forceload add ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`);
  for (let i = 0; i < 50; i++) {
    const r = await nether(`fill ${NB.x - 5} ${NB.y - 2} ${NB.z - 5} ${NB.x + 5} ${NB.y + 5} ${NB.z + 5} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  await nether(`fill ${NB.x - 4} ${NB.y} ${NB.z - 4} ${NB.x + 4} ${NB.y + 4} ${NB.z + 4} minecraft:air`);
  await nether(`fill ${NB.x - 4} ${NB.y - 1} ${NB.z - 4} ${NB.x + 4} ${NB.y - 1} ${NB.z + 4} minecraft:netherrack`);
  for (const d of BLACKSTONE) await nether(`setblock ${at(d).x} ${at(d).y} ${at(d).z} minecraft:blackstone`);
  await nether(`setblock ${at(DIG).x} ${at(DIG).y} ${at(DIG).z} minecraft:netherrack`);
  await nether(`kill @e[type=!minecraft:player,x=${NB.x - 6},y=${NB.y - 3},z=${NB.z - 6},dx=12,dy=10,dz=12]`);
  await nether(`tp {bot} ${NB.x + 0.5} ${NB.y} ${NB.z + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(NB.x + 0.5, NB.y, NB.z + 0.5)) < 1 && bot.entity.onGround, "in the Nether box", 30000);
  await eventually(() => BLACKSTONE.every((d) => bot.blockAt(at(d))?.name === "blackstone") && bot.blockAt(at(DIG))?.name === "netherrack", "the blackstone at the client", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  if (pickaxe) await arena.cmd("give {bot} minecraft:wooden_pickaxe[damage=54] 1");
  await eventually(() => (carried().acacia_door ?? 0) >= 3 && (!pickaxe || (carried().wooden_pickaxe ?? 0) >= 1), "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await sleep(1000);
}

for (const name of CASES) {
  for (let rep = 1; rep <= REPS; rep++) {
    const arm = ARM === "ab" ? (rep % 2 === 1 ? "line" : "fix") : ARM === "line" ? "line" : "fix";
    test(`25b2 ${name} #${rep} (${arm}): in the Nether, no iron, no stone, blackstone at hand: the pickaxe made`, { timeout: 150000 }, async (t) => {
      const bot = arena.bot;
      blackstonePickKnobs.on = arm === "fix";
      await layBox(name === "spare");
      const lines: string[] = [];
      const onLine = (what: unknown): void => {
        lines.push(String(what).slice(0, 300));
      };
      bot.on("pickaxe_first" as never, onLine as never);
      const cursor = arena.body.events.cursor();
      const t0 = Date.now();
      let outcome = "";
      try {
        if (name === "spare") {
          arena.body.reflexes.start();
          // A new pickaxe beside the worn one (stone, or a second wooden one), then the table back (the reaction's end).
          const made = (): boolean => (carried().stone_pickaxe ?? 0) > 0 || (carried().wooden_pickaxe ?? 0) >= 2;
          await eventually(made, "a new pickaxe", 60000).catch(() => undefined);
          await eventually(() => (carried().crafting_table ?? 0) >= 1, "the table back", 15000).catch(() => undefined);
          await sleep(1500);
          outcome = made() ? "made" : "none made in 60 s";
        } else {
          const r = await arena.body.api().mine(at(DIG));
          outcome = `ok: ${JSON.stringify(r.collected)}`.slice(0, 120);
        }
      } catch (error) {
        outcome = `error: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("pickaxe_first" as never, onLine as never);
      }
      const seconds = (Date.now() - t0) / 1000;
      const c = carried();
      const left = BLACKSTONE.filter((d) => bot.blockAt(at(d))?.name === "blackstone").length;
      const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && /pickaxe|early_gear/.test(e.name) ? [`${e.name}: ${e.detail}`.slice(0, 300)] : []));
      const line = `MEASURE 25b2 case=${name} arm=${arm} rep=${rep} ${outcome}; ${seconds.toFixed(1)} s; pickaxes ${pickaxesOf(c)}; blackstone carried ${c.blackstone ?? 0}, at hand left ${left}/4; logs ${(c.acacia_log ?? 0) + (c.oak_log ?? 0)}, table ${c.crafting_table ?? 0} | lines: ${lines.join(" || ") || "none"} | events: ${events.join(" || ") || "none"}`;
      console.log(line);
      t.diagnostic(line);
      if (!CHECK) return;
      if (arm === "fix") assert.ok((c.stone_pickaxe ?? 0) >= 1, "the fix: a stone pickaxe of the blackstone");
      else assert.ok((c.stone_pickaxe ?? 0) === 0 && (c.wooden_pickaxe ?? 0) >= 1 && left === 4, "the line: wood, the blackstone left");
    });
  }
}
