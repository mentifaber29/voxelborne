// Round 20d4 on the server (docs/phases/20d4.md, stationBack.ts stationBackKnobs.spare): the owner's 142 (2026-12-05, against
// 20d3's recommendation): the body's other take-backs of its own stations spare obsidian and a portal's frame now; they walk
// round, else leave the station. The sky arena, a diamond pickaxe (obsidian in 9.4 s, as the End run's kit), each take-back
// called as the body calls it with its station behind obsidian:
//   9i  releaseTable of the run's kept crafting table (the program's end: body.ts), crafting.ts takeStationBack;
//   6s  takeStationBack of mc.smelt's own furnace (crafting.ts smelt);
//   7x  the cook's fetch back of a load left in the body's own furnace (cook.ts cookNow "back": fetchLoad, packStation), an
//       iron ingot in its output (a smelt cut short).
// Layouts (STATION20D4_LAYOUTS, a comma list; default all):
//   round   the station 3 east, obsidian 2 east at the feet and the head (20d3's guard drill): the station in reach, its faces
//           toward the eyes hidden; a way round on foot (a step south or north);
//   walled  the station 3 east with obsidian on its four sides and over it: no face in sight from anywhere on foot;
//   far     the station 6 east (beyond reach) and a wall of obsidian across the arena at 3 east, 9 high (the dig's walk to reach
//           has no way but through it);
//   tube    (7x only) a closed tube of bedrock, 1 wide and 2 high, in three rows across the arena (about 68 blocks of walking
//           from its west end, where the bot stands, to the furnace at the far end), one obsidian at the feet across the last
//           row (the plug): with a diamond pickaxe that way costs about 97 and is cheap by 7x's check (at most 1.6 times its
//           length plus 6, about 115), and it is the only way, so 7x's own walk to the furnace (cook.ts fetchLoad,
//           withStation) digs the plug on the line. (First tries with walls of obsidian: the cheapest way went through a wall,
//           31 long and dear, or 7x's way search of 1 s ran out under load: the line left the load in 5 of 6.)
// Arms: line (stationBackKnobs.spare off) and fix (on), the order turned each rep; STATION20D4_REPS reps (default 3); the takes
// STATION20D4_BACKS (default "9i,6s,7x"; far: 9i only; tube: 7x only). After the walled reps, what then (both arms): 9i a craft of a stone
// pickaxe with 4 oak planks and no table carried (19g4: a new table of the planks), 6s a smelt of a raw iron with 8 cobblestone
// and a table carried (a new furnace of the 8). One STATION20D4 line a rep: the arm, the words, what was dug, the obsidian left,
// the station's fate, the walk, the time.
// Run: npx tsx tools/coordinator/lockrun.ts 4 "20d4 back" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stationBack20d4.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { cookNow, forgetCooking, noteSmeltLeft } from "./cook";
import { craft, leftTablesOf, releaseTable, smelt, takeStationBack, type TableKeep } from "./crafting";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { stationBackKnobs } from "./stationBack";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

type Layout = "round" | "walled" | "far" | "tube";
type Back = "9i" | "6s" | "7x";

const REPS = Math.max(1, Number(process.env.STATION20D4_REPS ?? 3));
const LAYOUTS = (process.env.STATION20D4_LAYOUTS ?? "round,walled,far,tube").split(",").map((s) => s.trim()).filter(Boolean) as Layout[];
const BACKS = (process.env.STATION20D4_BACKS ?? "9i,6s,7x").split(",").map((s) => s.trim()).filter(Boolean) as Back[];

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("Back20d4");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  stationBackKnobs.spare = true;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  forgetCooking(arena.bot);
  leftTablesOf(arena.bot).length = 0;
});

/** The layout's cells, relative to the arena's centre: the station and the obsidian. */
function cellsOf(layout: Layout): { station: Vec3Like; obsidian: Vec3Like[] } {
  if (layout === "round") return { station: arena.at(3, 0, 0), obsidian: [arena.at(2, 0, 0), arena.at(2, 1, 0)] };
  if (layout === "walled") return { station: arena.at(3, 0, 0), obsidian: [arena.at(2, 0, 0), arena.at(4, 0, 0), arena.at(3, 0, 1), arena.at(3, 0, -1), arena.at(3, 1, 0)] };
  if (layout === "tube") {
    // 20d4: the tube's one obsidian, the plug (its walls bedrock: the box x -12..12, z -1..5, y 0..2 less the rows and turns).
    return { station: arena.at(10, 0, 4), obsidian: [arena.at(TUBE_PLUG, 0, 4)] };
  }
  const wall: Vec3Like[] = [];
  for (let y = 0; y <= 8; y++) for (let z = -12; z <= 12; z++) wall.push(arena.at(3, y, z));
  return { station: arena.at(6, 0, 0), obsidian: wall };
}

/** 20d4 tube: the plug's x in the last row (z 4), at the feet; the head's cell over it is air (no way over: the roof). */
const TUBE_PLUG = 0;

const v = (p: Vec3Like): Vec3 => new Vec3(p.x, p.y, p.z);
const obsidianLeft = (cells: Vec3Like[]): number => cells.filter((c) => arena.bot.blockAt(v(c))?.name === "obsidian").length;

async function lay(layout: Layout, back: Back): Promise<{ station: Vec3Like; obsidian: Vec3Like[]; item: string }> {
  const { station, obsidian } = cellsOf(layout);
  const item = back === "9i" ? "crafting_table" : "furnace";
  if (layout === "far") await h.fill(arena.at(3, 0, -12), arena.at(3, 8, 12), "obsidian");
  else if (layout === "tube") {
    await h.fill(arena.at(-12, 0, -1), arena.at(12, 2, 5), "bedrock");
    for (const z of [0, 2, 4]) await h.fill(arena.at(-11, 0, z), arena.at(11, 1, z), "air");
    await h.fill(arena.at(11, 0, 1), arena.at(11, 1, 1), "air");
    await h.fill(arena.at(-11, 0, 3), arena.at(-11, 1, 3), "air");
    const plug = arena.at(TUBE_PLUG, 0, 4);
    await arena.cmd(`setblock ${plug.x} ${plug.y} ${plug.z} minecraft:obsidian`);
    const west = arena.at(-11, 0, 0);
    await arena.cmd(`tp {bot} ${west.x + 0.5} ${west.y} ${west.z + 0.5} -90 0`);
  } else for (const c of obsidian) await arena.cmd(`setblock ${c.x} ${c.y} ${c.z} minecraft:obsidian`);
  const nbt = back === "7x" ? `{Items:[{Slot:2b,id:"minecraft:iron_ingot",count:1}]}` : "";
  await arena.cmd(`setblock ${station.x} ${station.y} ${station.z} minecraft:${item}${item === "furnace" ? "[facing=west]" : ""}${nbt}`);
  await h.give("diamond_pickaxe");
  const bot = arena.bot;
  await eventually(() => bot.blockAt(v(station))?.name === item && obsidianLeft(obsidian) === obsidian.length, "the station behind obsidian", 15000);
  if (layout === "tube") await eventually(() => bot.entity.position.distanceTo(new Vec3(arena.at(-11, 0, 0).x + 0.5, arena.at(-11, 0, 0).y, arena.at(-11, 0, 0).z + 0.5)) < 0.6, "the bot at the tube's west end", 10000);
  else await bot.look(-Math.PI / 2, 0, true);
  await sleep(300);
  return { station, obsidian, item };
}

/** The take-back as the body calls it: its words, or the error it threw. */
async function takeBack(back: Back, station: Vec3Like, signal: AbortSignal): Promise<string> {
  const ctx = arena.body.context(signal);
  const at = v(station);
  if (back === "9i") {
    const keep: TableKeep = { kept: { at, dimension: "overworld", crafts: 1 } };
    return (await releaseTable(ctx, keep, "the program's end")) ?? "nothing kept";
  }
  if (back === "6s") return takeStationBack(ctx, at, "furnace");
  noteSmeltLeft(arena.bot, { at: station, ours: true, input: "raw_iron", inputLeft: 0, out: 1, output: "iron_ingot", fuel: null });
  return cookNow(ctx, { what: "back", why: "20d4 drill: a load left in the body's own furnace", cut: false, at: station });
}

interface RepLine {
  arm: string;
  line: string;
  left: number;
  total: number;
  dug: string[];
  carried: number;
  standing: boolean;
  walked: number;
  words: string;
}

async function once(layout: Layout, back: Back, arm: "line" | "fix", rep: number): Promise<RepLine> {
  const bot = arena.bot;
  stationBackKnobs.spare = arm === "fix";
  const { station, obsidian, item } = await lay(layout, back);
  const had = inventoryCount(bot, item);
  const start = bot.entity.position.clone();
  let walked = 0;
  const dug: string[] = [];
  const timer = setInterval(() => {
    const d = (bot as unknown as { targetDigBlock?: { name: string } | null }).targetDigBlock;
    if (d && !dug.includes(d.name)) dug.push(d.name);
    if (bot.entity) walked = Math.max(walked, bot.entity.position.distanceTo(start));
  }, 100);
  const controller = new AbortController();
  const cut = setTimeout(() => controller.abort(), 150_000);
  const t0 = Date.now();
  const words = await takeBack(back, station, controller.signal).then(
    (w) => w,
    (e: unknown) => (e instanceof ActionError ? `thrown ${e.code}: ${e.message}` : `thrown: ${e instanceof Error ? e.message : String(e)}`)
  );
  const secs = (Date.now() - t0) / 1000;
  clearTimeout(cut);
  clearInterval(timer);
  bot.stopDigging();
  await sleep(1500);
  const left = obsidianLeft(obsidian);
  const carried = inventoryCount(bot, item) - had;
  const standing = bot.blockAt(v(station))?.name === item;
  const p = bot.entity.position;
  const line = `${back} ${layout} ${arm} #${rep}: ${secs.toFixed(1)} s; dug at ${dug.join(",") || "nothing"}; obsidian ${left} of ${obsidian.length}; the ${item} ${standing ? "standing" : "gone"}, carried ${carried >= 0 ? "+" : ""}${carried}; walked ${walked.toFixed(1)} (at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}); "${words.slice(0, 420)}"`;
  console.log(`STATION20D4 ${line}`);
  return { arm, line, left, total: obsidian.length, dug, carried, standing, walked, words };
}

/** 20d4: after the walled take-back, what then: 9i a craft that needs a table, 6s a smelt that needs a furnace (both arms). */
async function then(back: Back, arm: "line" | "fix", rep: number, station: Vec3Like, obsidian: Vec3Like[]): Promise<string> {
  const bot = arena.bot;
  const controller = new AbortController();
  const ctx = arena.body.context(controller.signal);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let out: string;
  if (back === "9i") {
    for (const [item, n] of [["oak_planks", 4], ["cobblestone", 3], ["stick", 2]] as const) await h.give(item, n);
    out = await craft(ctx, "stone_pickaxe", 1).then(
      (r) => `crafted ${r.crafted.count} ${r.crafted.name}${r.table ? `: ${r.table}` : ""}`,
      (e: unknown) => `thrown: ${e instanceof Error ? e.message : String(e)}`
    );
  } else {
    for (const [item, n] of [["cobblestone", 8], ["raw_iron", 1], ["coal", 1], ["crafting_table", 1]] as const) await h.give(item, n);
    out = await smelt(ctx, "raw_iron", 1).then(
      (r) => `smelted ${JSON.stringify(r.smelted)}${r.furnace ? `: ${r.furnace}` : ""}`,
      (e: unknown) => `thrown: ${e instanceof Error ? e.message : String(e)}`
    );
  }
  await sleep(1000);
  const stations = arena.body.events
    .since(cursor)
    .filter((e) => e.type === "reflex" && (e as { name?: string }).name === "station")
    .map((e) => String((e as { detail?: string }).detail ?? "").slice(0, 200));
  const item = back === "9i" ? "crafting_table" : "furnace";
  const line = `${back} walled then ${arm} #${rep}: ${((Date.now() - t0) / 1000).toFixed(1)} s; ${out.slice(0, 300)}; ${item}s carried ${inventoryCount(bot, item)}, the one left ${bot.blockAt(v(station))?.name === item ? "standing" : "gone"}; obsidian ${obsidianLeft(obsidian)} of ${obsidian.length}; station lines: ${stations.join(" | ") || "none"}`;
  console.log(`STATION20D4 ${line}`);
  return line;
}

for (const layout of LAYOUTS) {
  for (const back of BACKS) {
    if (layout === "far" && back !== "9i") continue;
    if (layout === "tube" && back !== "7x") continue;
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of rep % 2 === 1 ? (["line", "fix"] as const) : (["fix", "line"] as const)) {
        test(`20d4 ${back} ${layout} ${arm} #${rep}: the take-back of a station behind obsidian: the line digs it, the fix walks round or leaves the station, the obsidian whole`, { timeout: 240_000 }, async (t) => {
          const r = await once(layout, back, arm, rep);
          t.diagnostic(r.line);
          if (layout === "walled" && back !== "7x") {
            const { station, obsidian } = cellsOf(layout);
            t.diagnostic(await then(back, arm, rep, station, obsidian));
            if (arm === "fix") {
              assert.equal(obsidianLeft(obsidian), obsidian.length, `then: ${r.line}`);
              if (back === "9i") assert.equal(inventoryCount(arena.bot, "crafting_table"), 1, `then: a table of the planks, carried: ${r.line}`);
              else assert.ok(inventoryCount(arena.bot, "iron_ingot") >= 1, `then: smelted in a furnace of the 8: ${r.line}`);
            }
          }
          if (back === "7x" && layout !== "tube") {
            // 7x's fetch walks to the furnace in sight by a cheap way before its pack (cook.ts fetchLoad, withStation): measured.
            assert.equal(r.left, r.total, r.line);
            return;
          }
          if (arm === "fix") {
            assert.equal(r.left, r.total, r.line);
            assert.ok(!r.dug.includes("obsidian"), r.line);
            if (layout === "round") {
              assert.equal(r.carried, 1, r.line);
              assert.equal(r.standing, false, r.line);
            } else {
              assert.equal(r.standing, true, r.line);
              assert.equal(r.carried, 0, r.line);
            }
          } else {
            assert.ok(r.left < r.total, `the line digs the obsidian: ${r.line}`);
          }
        });
      }
    }
  }
}
