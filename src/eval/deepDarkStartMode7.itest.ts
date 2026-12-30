// Round mode7 (docs/phases/mode7.md): the deep dark's start at a real city of the tests' seed, and the way from it to the
// city's floor. mode6's runs at city E (docs/phases/mode6.md, section 5) began 24 blocks over the city's floor, in a cave
// of its own (deepDarkStart.ts: the lowest floor of the nearest column with one, from -54 up to -20), and twice the model
// found no way from there down to a shrieker.
//
// Probes (MODE7START, comma-separated):
//  - "stands": the bot a spectator, at each of mode4's five cities and each side of it 100 blocks out: the stand the start
//    takes there, the stand nearest the city's depth, and from each the cells a body walks to without digging (drops of 3
//    at most, steps of 1): the lowest of them and how many lie within 4 blocks of a sculk shrieker at the city's depth.
//  - "start": the start itself (startInDeepDark, 100 blocks out, as ac5's) at each of the five cities, the bot in
//    survival: its trace record, the stand, whether at the city's depth and the cells by shriekers counted there. With
//    MODE7=off the line's.
//  - "walk": the bot in survival at city E's stand of mode6's runs, the scenario's kit, the deep dark's task mode: one
//    mc.goTo to the floor beside a shrieker of the city (WALK_TO, x,y,z), as the model's programs walked, timed.
//
//   MODE7START=stands npm run test:file -- src/eval/deepDarkStartMode7.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { reachableCells } from "../body/reflexes";
import { setTaskModes } from "../body/taskMode";
import { openArena, type Arena } from "../body/testing/arena";
import { sleep } from "../body/testing/helpers";
import type { Vec3Like } from "../core/worldState";
import { floorIn, floorNear, sideOf, startInDeepDark, startKnobs } from "./deepDarkStart";

const ASKED = (process.env.MODE7START ?? "stands").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
let arena: Arena;

before(async () => {
  arena = await openArena("Mode7StartBot");
});
after(async () => {
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;

/** mode4's five cities of the tests' seed, A to E (their middles; docs/phases/mode4.md, section 2). */
const CITIES: Array<{ name: string; x: number; z: number }> = [
  { name: "A", x: -13616, z: -2560 },
  { name: "B", x: -13248, z: -320 },
  { name: "C", x: -12160, z: -4208 },
  { name: "D", x: -16480, z: -3456 },
  { name: "E", x: -15648, z: -4032 }
];
const FROM = 100;
const SIDES = ["west", "east", "north", "south"];

type Read = (cell: Vec3Like) => { name: string; boundingBox: string } | null;

function reader(): Read {
  const { bot } = arena;
  return (cell) => (bot.blockAt(new Vec3(cell.x, cell.y, cell.z)) as { name: string; boundingBox: string } | null) ?? null;
}

/** The floor nearest a column within `rings`, with its height in [y0, y1]. */
function floorNearIn(read: Read, x: number, z: number, y0: number, y1: number, rings = 24): Vec3Like | null {
  for (let d = 0; d <= rings; d++) {
    for (const [dx, dz] of d === 0 ? [[0, 0]] : [[0, d], [0, -d], [-d, 0], [d, 0], [d, d], [-d, -d], [d, -d], [-d, d]]) {
      const at = floorIn(read, x + dx, z + dz, 2, y0, y1);
      if (at) return at;
    }
  }
  return null;
}

/** From a stand, the cells walked to without digging: the lowest, and those within 4 of a shrieker at the city's depth. */
function walkFrom(read: Read, stand: Vec3Like, shriekers: readonly Vec3Like[]): { cells: number; lowest: number; nearShrieker: number; nearest: number } {
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => read({ x, y, z });
  const cells = reachableCells(lookup, stand, 80_000, 140, { dry: true });
  let lowest = stand.y;
  let near = 0;
  let nearest = 999;
  for (const c of cells) {
    lowest = Math.min(lowest, c.y);
    for (const s of shriekers) {
      const d = Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z);
      nearest = Math.min(nearest, d);
      if (d <= 4) {
        near++;
        break;
      }
    }
  }
  return { cells: cells.length, lowest, nearShrieker: near, nearest: Math.round(nearest) };
}

test("mode7 stands: the start's stand and the one nearest the city's depth at five cities, and the walk from each", skip("stands"), async () => {
  const { bot } = arena;
  await arena.cmd("gamemode spectator {bot}");
  const read = reader();
  const id = bot.registry.blocksByName.sculk_shrieker.id;
  for (const city of CITIES) {
    for (let side = 0; side < 4; side++) {
      const at = sideOf(city, FROM, side);
      // Halfway between the side and the city's middle, so the chunks of both are held.
      await world(`tp {bot} ${Math.round((at.x + city.x) / 2)} -45 ${Math.round((at.z + city.z) / 2)}`);
      let shriekers: Vec3Like[] = [];
      for (let i = 0; i < 30; i++) {
        await sleep(1000);
        shriekers = bot.findBlocks({ matching: id, maxDistance: 128, count: 400 }).filter((p) => p.y <= -36).map((p) => ({ x: p.x, y: p.y, z: p.z }));
        if (i >= 8 && read({ x: at.x, y: -45, z: at.z }) !== null) break;
      }
      const now = floorNear(read, at.x, at.z, 2);
      const deep = floorNearIn(read, at.x, at.z, -54, -36);
      const out: Record<string, unknown> = { city: city.name, side: SIDES[side], at, shriekers: shriekers.length, start: now };
      if (now) out.startWalk = walkFrom(read, now, shriekers);
      out.deep = deep;
      if (deep && (!now || deep.x !== now.x || deep.y !== now.y || deep.z !== now.z)) out.deepWalk = walkFrom(read, deep, shriekers);
      console.log(`MEASURE mode7start stands ${JSON.stringify(out)}`);
    }
  }
  await arena.cmd("gamemode survival {bot}");
  await world(`tp {bot} ${xyz(arena.at(0, 0, 0))}`);
  assert.ok(true);
});

test("mode7 start: the start itself at five cities, 100 blocks out", skip("start"), async () => {
  const { bot } = arena;
  const nextMove = (ms: number): Promise<boolean> =>
    new Promise((resolve) => {
      const onMove = (): void => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        bot.removeListener("forcedMove", onMove);
        resolve(false);
      }, ms);
      bot.once("forcedMove", onMove);
    });
  const help = { moved: nextMove, loaded: () => bot.waitForChunksToLoad().catch(() => undefined) as Promise<void>, sleep, ask: (c: string) => arena.cmd(c) };
  for (const city of CITIES) {
    let record: Record<string, unknown> | null = null;
    const t0 = Date.now();
    await startInDeepDark(bot, (c) => arena.cmd(c), { from: FROM }, city, (type, data) => {
      if (type === "deep_dark_start") record = data ?? null;
    }, help);
    const r = record as Record<string, unknown> | null;
    console.log(`MEASURE mode7start start ${JSON.stringify({ city: city.name, depthFirst: startKnobs.depthFirst, seconds: Math.round((Date.now() - t0) / 100) / 10, stand: r?.stand, deep: r?.deep, cave: r?.cave, cut: r?.cut, tried: (r?.tried as unknown[] | undefined)?.length })}`);
  }
  await arena.cmd("effect clear {bot}");
  await world(`tp {bot} ${xyz(arena.at(0, 0, 0))}`);
  assert.ok(true);
});

const STAND_E = { x: -15746, y: -21, z: -4032 };
const WALK_TO = (process.env.WALK_TO ?? "-15655,-44,-4068").split(",").map(Number);

test("mode7 walk: one mc.goTo from city E's stand of mode6's runs to the floor beside a shrieker, the deep dark's task mode", skip("walk"), async () => {
  const { bot, body } = arena;
  await arena.cmd("clear {bot}");
  for (const item of ["diamond_helmet", "diamond_chestplate", "diamond_leggings", "diamond_boots"]) await arena.cmd(`item replace entity {bot} armor.${item.split("_")[1] === "helmet" ? "head" : item.split("_")[1] === "chestplate" ? "chest" : item.split("_")[1] === "leggings" ? "legs" : "feet"} with minecraft:${item}`);
  for (const [item, n] of [["diamond_sword", 1], ["shield", 1], ["diamond_pickaxe", 1], ["cobblestone", 64], ["white_wool", 64], ["sand", 16], ["cooked_beef", 32]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await world(`tp {bot} ${STAND_E.x + 0.5} ${STAND_E.y} ${STAND_E.z + 0.5}`);
  await sleep(8000);
  setTaskModes(bot, ["deep_dark"]);
  body.reflexes.start();
  const t0 = Date.now();
  const to = { x: WALK_TO[0]!, y: WALK_TO[1]!, z: WALK_TO[2]! };
  const r = await body.runProgram(`return await mc.goTo(${JSON.stringify(to)}, { range: 4, timeoutMs: 580000 });`, { timeoutMs: 590_000 }).catch((error: unknown) => ({ status: "error", error: String(error) }));
  const p = bot.entity.position;
  console.log(`MEASURE mode7start walk ${JSON.stringify({ to, seconds: Math.round((Date.now() - t0) / 100) / 10, status: (r as { status: string }).status, result: JSON.stringify((r as { value?: unknown; error?: unknown }).value ?? (r as { error?: unknown }).error ?? null).slice(0, 600), at: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 } })}`);
  body.reflexes.stop();
  setTaskModes(bot, []);
  await arena.cmd("effect clear {bot}");
  await world(`tp {bot} ${xyz(arena.at(0, 0, 0))}`);
  assert.ok(true);
});
