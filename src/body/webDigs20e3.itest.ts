// Round 20e3 on the server (docs/phases/20e3.md): the owner's word on 20e2's question 5 (2026-12-04): "a web is broken only
// with a sword or shears, else go round it or refuse" for the body's own digs too (cobweb.ts cobwebKnobs.bodyDigs), measured line
// against fix in the sky arena (easy, by day, no mob, the reflexes off: the dig alone). Arms (WEBDIG20E3_ARMS "line,fix",
// alternating rep by rep): `line` cobwebKnobs.bodyDigs off (20e2's code), `fix` on. Kits (WEBDIG20E3_KITS "none,sword,shears"):
// `none` an iron pickaxe held (slot 1), 32 cobblestone (slot 2), bread and 4 stone (the build's); `sword` the same and an iron sword (slot 3); `shears`
// the same and shears (slot 3). WEBDIG20E3_REPS reps of each arm and kit (1). WEBDIG20E3 the cases (default
// "strip,stair,stairall,build,sight"), each in stone laid into the arena (x -10..10, y 0..7, z -6..6 round the middle):
//   strip    (mc.stripMine takes y -58 to 120: not in the sky arena but in a box of stone in a barrier shell at STRIP, x 0..24,
//            y 10..18, z 0..12, force-loaded as stripMine9k.itest.ts's) the bot in a cell (2, 14, 6) facing east, a cobweb at
//            (4, 14, 6) in the tunnel's way; the "model's" mc.stripMine ({ y: the feet's, direction: "east", maxSeconds:
//            WEBDIG20E3_STRIP_S (30), fresh: true, want: { iron: 5 } }).
//   stair    the bot in a cell (0, 4, 0), a cobweb at (1, 3, 0) in the first step's lower cell east; mc.digDown(the arena's
//            y + 1, { direction: "east" }).
//   stairall the same with a cobweb in the first step's lower cell of each of the four ways; mc.digDown(y + 1).
//   build    no stone: a cobweb on the floor at (2, 0, 0) where a 1 by 1 by 1 structure of stone goes (the build's hands, src/build
//            execute.ts executeBuild with buildHands.ts, no state set by command); the report.
//   sight    the bot in a cell (0, 3, 0), a cobweb at (1, 4, 0) before the eyes, iron ore at (2, 4, 0) behind it (its west face
//            the only one open); the "model's" mc.mine of the ore (blocks.ts digOne's clearLineTo).
// One MEASURE line a case: the outcome (its error), the time, the cobwebs left of those laid, the webs broken (each web cell that
// turned to another block, with the item held then: the hand's or a tool's), the uses lost by the pickaxe, the sword and the
// shears, the case's own figures. Asserted since web1: with a sword or shears a web is cut, with neither (the fix) none.
//   npm run test:file -- src/body/webDigs20e3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { blockDataFor } from "../build/blockData";
import { parseBlockState } from "../build/blockState";
import { executeBuild } from "../build/execute";
import { structureFrom } from "../build/schematic";
import { buildHands } from "./buildHands";
import { cobwebKnobs } from "./cobweb";
import { forgetStripMine } from "./stripMine";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.WEBDIG20E3 ?? "strip,stair,stairall,build,sight").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.WEBDIG20E3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const KITS = (process.env.WEBDIG20E3_KITS ?? "none,sword,shears").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.WEBDIG20E3_REPS ?? 1);
const STRIP_S = Number(process.env.WEBDIG20E3_STRIP_S ?? 30);
const TAG = "webdig20e3";
/** The strip case's place (in the overworld, as stripMine9k.itest.ts's IRON at 15000): y 0 is the frame's. */
const STRIP = { x: 15600, y: 0, z: 15000 };

let arena: Arena;
const h = arenaHelpers(() => arena);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const data = blockDataFor();

function applyArm(arm: string): void {
  cobwebKnobs.bodyDigs = arm === "fix";
}

before(async () => {
  arena = await openArena("WebDigBot20e3");
  setPerception(arena.bot, VANILLA);
  console.log(`WEBDIG20E3 difficulty: ${await arena.cmd("difficulty")}`);
  if (ONLY.includes("strip")) await h.run(`forceload add ${STRIP.x - 4} ${STRIP.z - 4} ${STRIP.x + 28} ${STRIP.z + 16}`);
});

after(async () => {
  applyArm("fix");
  if (arena && ONLY.includes("strip")) await h.run(`forceload remove ${STRIP.x - 4} ${STRIP.z - 4} ${STRIP.x + 28} ${STRIP.z + 16}`).catch(() => undefined);
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** A command tried again while the chunks load (stripMine9k.itest.ts's fill). */
async function runLoaded(c: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const out = await h.run(c);
    if (!/not loaded|Cannot place blocks outside/i.test(out)) return;
    if (attempt > 60) throw new Error(`${c} answered "${out}"`);
    await sleep(250);
  }
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
}

const at = (dx: number, dy: number, dz: number): Vec3 => {
  const p = arena.at(dx, dy, dz);
  return new Vec3(p.x, p.y, p.z);
};
/** The frame of a case's cells: STRIP's for the strip, the arena's else. */
let frame: { x: number; y: number; z: number } | null = null;
const base = (): { x: number; y: number; z: number } => frame ?? arena.origin;
const rel = (p: { x: number; y: number; z: number }): string => `(${p.x - base().x}, ${p.y - base().y}, ${p.z - base().z})`;
const cell = (dx: number, dy: number, dz: number): Vec3 => new Vec3(base().x + dx, base().y + dy, base().z + dz);

/** The kit: an iron pickaxe held (slot 1), 32 cobblestone (slot 2), bread (slot 4), 4 stone (slot 5, the build's), with `sword` an iron sword or `shears` shears (slot 3). */
async function kit(which: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:iron_pickaxe");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:cobblestone 32");
  if (which === "sword") await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:iron_sword");
  if (which === "shears") await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:shears");
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:bread 16");
  await arena.cmd("item replace entity {bot} hotbar.4 with minecraft:stone 4");
  await eventually(() => bot.inventory.slots[36]?.name === "iron_pickaxe" && bot.inventory.slots[37]?.name === "cobblestone" && bot.inventory.slots[39]?.name === "bread" && bot.inventory.slots[40]?.name === "stone" && (which === "none" || bot.inventory.slots[38]?.name === (which === "sword" ? "iron_sword" : "shears")), "the kit", 8000);
  if (bot.quickBarSlot === 0) bot.setQuickBarSlot(1);
  bot.setQuickBarSlot(0);
}

/** The uses left of each tool carried (pickaxe, sword, shears), by name. */
function uses(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) if (/_pickaxe$|_sword$|^shears$/.test(i.name)) out[i.name] = (out[i.name] ?? 0) + (i.maxDurability ?? 0) - (i.durabilityUsed ?? 0);
  return out;
}

/** The stone laid round the middle (x -10..10, y 0..7, z -6..6), then the case's cells; waits for the client to have the last. */
async function lay(stone: boolean, cells: Array<[number, number, number, string]>): Promise<void> {
  if (stone) await h.run(`fill ${arena.origin.x - 10} ${arena.origin.y} ${arena.origin.z - 6} ${arena.origin.x + 10} ${arena.origin.y + 7} ${arena.origin.z + 6} minecraft:stone`);
  for (const [dx, dy, dz, block] of cells) await h.run(`setblock ${arena.origin.x + dx} ${arena.origin.y + dy} ${arena.origin.z + dz} minecraft:${block}`);
  const [dx, dy, dz, block] = cells[cells.length - 1];
  await eventually(() => arena.bot.blockAt(at(dx, dy, dz))?.name === block, "the case's blocks", 8000);
}

/** The bot to `cell` (feet, relative), facing east, until the client has it there. */
async function putBot(cell: [number, number, number]): Promise<void> {
  const bot = arena.bot;
  const [x, y, z] = cell;
  await arena.cmd(`tp {bot} ${arena.origin.x + x + 0.5} ${arena.origin.y + y} ${arena.origin.z + z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (arena.origin.x + x + 0.5)) < 0.05 && Math.abs(bot.entity.position.y - (arena.origin.y + y)) < 0.05 && bot.entity.onGround, "in its cell", 8000);
  await sleep(500);
}

/** The case's place laid and the bot put in it: its webs (relative cells). */
async function setUp(name: string): Promise<Array<[number, number, number]>> {
  if (name === "strip") {
    const B = STRIP;
    await runLoaded(`fill ${B.x - 1} ${B.y + 9} ${B.z - 1} ${B.x + 25} ${B.y + 19} ${B.z + 13} minecraft:barrier`);
    await runLoaded(`fill ${B.x} ${B.y + 10} ${B.z} ${B.x + 24} ${B.y + 18} ${B.z + 12} minecraft:stone`);
    await h.run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 8},z=${B.z - 2},dx=28,dy=14,dz=16]`);
    for (const [x, y, z, block] of [[2, 14, 6, "air"], [2, 15, 6, "air"], [4, 14, 6, "cobweb"]] as Array<[number, number, number, string]>) await runLoaded(`setblock ${B.x + x} ${B.y + y} ${B.z + z} minecraft:${block}`);
    await arena.cmd(`tp {bot} ${B.x + 2.5} ${B.y + 14} ${B.z + 6.5} -90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (B.x + 2.5)) < 0.05 && Math.abs(arena.bot.entity.position.y - (B.y + 14)) < 0.05 && arena.bot.entity.onGround, "in its cell", 20000);
    await eventually(() => arena.bot.blockAt(new Vec3(B.x + 4, B.y + 14, B.z + 6))?.name === "cobweb" && arena.bot.blockAt(new Vec3(B.x + 8, B.y + 14, B.z + 6))?.name === "stone", "the rock at the client", 20000);
    await sleep(500);
    return [[4, 14, 6]];
  }
  if (name === "stair" || name === "stairall") {
    const webs: Array<[number, number, number]> = name === "stair" ? [[1, 3, 0]] : [[1, 3, 0], [-1, 3, 0], [0, 3, 1], [0, 3, -1]];
    await lay(true, [[0, 4, 0, "air"], [0, 5, 0, "air"], ...webs.map(([x, y, z]) => [x, y, z, "cobweb"] as [number, number, number, string])]);
    await putBot([0, 4, 0]);
    return webs;
  }
  if (name === "build") {
    await lay(false, [[2, 0, 0, "cobweb"]]);
    await putBot([0, 0, 0]);
    return [[2, 0, 0]];
  }
  if (name === "sight") {
    await lay(true, [
      [0, 3, 0, "air"],
      [0, 4, 0, "air"],
      [1, 4, 0, "cobweb"],
      [2, 4, 0, "iron_ore"]
    ]);
    await putBot([0, 3, 0]);
    return [[1, 4, 0]];
  }
  throw new Error(`no case ${name}`);
}

async function digCase(name: string, arm: string, kitName: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await arena.reset();
  applyArm(arm);
  await kit(kitName);
  forgetStripMine(bot);
  frame = name === "strip" ? STRIP : null;
  const webs = await setUp(name);
  const uses0 = uses();
  // Every web broken (its cell turned to another block), with the item held then (the hand's or a tool's). (mineflayer's
  // diggingCompleted gives the new block, and its dig drops every listener of it.)
  const webDigs: string[] = [];
  const t0 = Date.now();
  const onDug = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (old?.name === "cobweb" && now && now.name !== "cobweb") webDigs.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${rel(old.position)} with ${bot.heldItem?.name ?? "the hand"}`);
  };
  bot.on("blockUpdate", onDug as never);
  let outcome = "";
  let result: unknown = null;
  let figures: Record<string, unknown> = {};
  try {
    if (name === "build") {
      const origin = at(2, 0, 0);
      const structure = structureFrom({ x: 1, y: 1, z: 1 }, data.dataVersion, () => parseBlockState("stone"));
      const signal = AbortSignal.timeout(60_000);
      const hands = buildHands(arena.body.context(signal), {
        data,
        region: { min: origin, max: origin },
        settled: () => arena.body.settled(),
        cleanup: () => arena.body.context(AbortSignal.timeout(60_000))
      });
      try {
        const report = await executeBuild(structure, origin, hands, data, { signal });
        outcome = "ok";
        figures = { placed: report.placed, dug: report.dug, failures: report.failures.map((f) => `${f.kind}: ${String(f.why).slice(0, 200)}`), there: bot.blockAt(origin)?.name ?? "?" };
      } catch (error) {
        outcome = `threw: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
      } finally {
        hands.release();
      }
    } else {
      const y = arena.origin.y;
      const code =
        name === "strip"
          ? `return await mc.stripMine({ y: ${STRIP.y + 14}, direction: "east", maxSeconds: ${STRIP_S}, fresh: true, want: { iron: 5 } });`
          : name === "stair"
            ? `return await mc.digDown(${y + 1}, { direction: "east" });`
            : name === "stairall"
              ? `return await mc.digDown(${y + 1});`
              : `return await mc.mine({ x: ${arena.origin.x + 2}, y: ${y + 4}, z: ${arena.origin.z} });`;
      const r = await arena.body.runProgram(code, { timeoutMs: (STRIP_S + 60) * 1000 });
      const err = (r as { error?: { code?: string; message?: string } }).error;
      outcome = `${r.status}${err ? ` ${err.code ?? ""}: ${String(err.message).slice(0, 300)}` : ""}`;
      result = r.value ?? null;
      if (name === "sight") figures = { ore: bot.blockAt(at(2, 4, 0))?.name ?? "?" };
    }
  } finally {
    bot.removeListener("blockUpdate", onDug as never);
  }
  const uses1 = uses();
  const left = webs.filter(([x, y, z]) => bot.blockAt(cell(x, y, z))?.name === "cobweb").length;
  const data_ = {
    outcome,
    seconds: r1((Date.now() - t0) / 1000),
    websLaid: webs.length,
    websLeft: left,
    webDigs,
    wear: Object.fromEntries(Object.keys(uses0).map((k) => [k, uses0[k] - (uses1[k] ?? 0)])),
    end: rel(bot.entity.position.floored()),
    ...figures,
    ...(result !== null ? { result: JSON.stringify(result).slice(0, 900) } : {})
  };
  console.log(`MEASURE ${TAG} ${name} ${kitName} ${arm} ${rep} ${JSON.stringify(data_)}`);
  // web1 (docs/phases/web1.md): this test only measured, and stayed green while no dig cut a web (dig1 to web1).
  if (kitName !== "none") assert.ok(left < webs.length, `a web cut with the ${kitName}: ${outcome}`);
  else if (arm === "fix") assert.equal(left, webs.length, `no web broken with neither a sword nor shears: ${outcome}`);
}

for (const name of ONLY) {
  for (const kitName of KITS) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`web digs 20e3 ${name} ${kitName} ${arm} ${rep}: a cobweb in the way of the body's dig`, { timeout: (STRIP_S + 120) * 1000 }, async () => {
          await digCase(name, arm, kitName, rep);
        });
      }
    }
  }
}
