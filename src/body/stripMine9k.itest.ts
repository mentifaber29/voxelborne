// Round 9k on the server: mc.stripMine in built rock, the vanilla perception profile (stripMine.ts, stripPlan.ts).
// The owner (2026-11-24, translated): a strip mine with one-wide shafts left and right "to see as many blocks as
// possible", secured "with several tests, also cases where it comes upon lava (at foot height, in the floor, at the
// ceiling and so on: it is to build it shut and turn 90 degrees, or go back when it cannot go on and dig along elsewhere
// a few blocks behind), and that resources are mined correctly; and tests where it looks for lava for the portal, comes
// upon some, then correctly builds up to the lava lake and casts the portal".
//
// The places (barrier shells round them, the natural world's caves kept out; natural spawning off while the file runs):
//  - IRON, at y 16 (x 15000.., z 15000..): stone x 0..60, y 10..26, z 0..32; the bot in its cell (2, 16, 16), east.
//    Seven veins of iron (22 ore) each with one block in a cell the pattern sees (a wall, the floor or the ceiling of
//    the main tunnel, a shaft's side, its floor, its roof, its end) and the rest behind it (the vein rule's); and a
//    vein of 2 the pattern does not see (between two shafts at the feet's row). want { iron: 22 }: it stops with all of
//    the 22 raw iron, the 2 out of sight left. "stair": the same 6 higher, the call's own stair down to y 16 first.
//  - LAVA, WATER, GRAVEL, DEAD END, at y 16 (x 15100..): stone x 0..30, y 10..24, z 0..24; the bot at (2, 16, 12), east;
//    the shafts' stands at x 2, 6, 10, 14 (strip1: every BRANCH_EVERY 4; 2, 5, 8, 11 at 9k's 3). By the case (STRIP9K names them):
//      feet: a pool of lava (x 10..12, z 11..13) at the feet's height ahead; floor: in the floor ahead (y 15);
//      ceiling: over the head ahead (y 18); side: beside the next cell, in the tunnel's wall (z 13); shaft: beside a
//      shaft's third cell (the third stand + 1, z 15, y 17); behind: behind a shaft's last cell (the third stand, z 17,
//      y 17), where it runs in;
//      water: a water source beside the next cell at the feet and the head (x 10, z 13); gravel: a column of gravel
//      over the way (x 10..11, y 18..22); deadend: bedrock across the way at x 10 and along both its walls x 6..9.
//    Each: lava ticks counted (fire resistance worn as a measure only), the opening sealed, no lava in a cell of the
//    call's own after, the tunnel on another way (or the shaft cut short) and on mining for its time.
//  - PORTAL, at y -54 (x 15200..): deepslate x 0..30, y -60..-44, z 0..24; the bot at (2, -54, 12), east, with the
//    cast's kit. wall: a cave (x 10..22, z 4..20) of lava at y -56..-55 under air at -54..-50 behind the wall at x 9;
//    floor: lava at y -55 (x 6..16, z 6..18) under the rock the tunnel runs in; ceiling: a lake of lava at y -52..-51
//    (x 6..16, z 6..18) under cave air at -50..-47, over the tunnel. want { lava: true }: it stops one over the lava's top
//    with the lava in sight (ceiling: climbed to it); then mc.castPortal() as a program would, the portal counted.
// Needs a running server (MC_SERVER, under lockrun). STRIP9K=iron,stair,feet,... picks cases (default all);
// STRIP9K_REPS repeats each; STRIP9K_LOG appends the MEASURE lines to a file; STRIP9K_CAST=0 skips the casts.
// Run with: npx tsx tools/coordinator/lockrun.ts N "9k strip" --limit 120 -- npx tsx --test --test-concurrency=1 src/body/stripMine9k.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCasts } from "./castMemory";
import { ironReserveKnobs } from "./ironBudget";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStripMine, stripMemoryOf, type StripMineResult } from "./stripMine";
import { BRANCH_EVERY } from "./stripPlan";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = "iron,stair,feet,floor,ceiling,side,shaft,behind,water,gravel,deadend,cave,cavefull,worn,wornlater,lavaworn,wall,lakefloor,lakeceiling";
const ONLY = (process.env.STRIP9K ?? ALL).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.STRIP9K_REPS ?? 1);
const LOG = process.env.STRIP9K_LOG ?? "";
const CAST = process.env.STRIP9K_CAST !== "0";
// 14s2 (ironBudget.ts ironWantFloor): with the floor on, a call for iron goes on for the kit's iron and the reserve (41 here,
// with no armour: more than the place's 24 ore), so the iron and stair cases measure the want's own stop with it off, their
// round's case; STRIP9K_FLOOR=on runs them with it (the floor's own drill: ironMine14s2.itest.ts).
ironReserveKnobs.mine = (process.env.STRIP9K_FLOOR ?? "off") === "on";

let arena: Arena;
const IRON = { x: 15000, y: 0, z: 15000 };
const SMALL = { x: 15100, y: 0, z: 15000 };
const DEEP = { x: 15200, y: 0, z: 15000 };

const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("StripMineBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  for (const B of [IRON, SMALL, DEEP]) await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`);
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const B of [IRON, SMALL, DEEP]) await run(`forceload remove ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`).catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

/** A fill in the frame of B, sliced along x to the command's limit, tried again while the chunks load. */
async function fill(B: { x: number; y: number; z: number }, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((Math.abs(y1 - y0) + 1) * (Math.abs(z1 - z0) + 1))));
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += per) {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x} ${B.y + y0} ${B.z + z0} ${B.x + Math.min(Math.max(x0, x1), x + per - 1)} ${B.y + y1} ${B.z + z1} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 60) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  }
}
const set = (B: { x: number; y: number; z: number }, x: number, y: number, z: number, block: string): Promise<void> => fill(B, x, y, z, x, y, z, `minecraft:${block}`);
const nameAt = (B: { x: number; y: number; z: number }, x: number, y: number, z: number): string | undefined => arena.bot.blockAt(new Vec3(B.x + x, B.y + y, B.z + z))?.name;

/** A box of `rock` with a barrier shell, the entities in it gone. */
async function box(B: { x: number; y: number; z: number }, x1: number, y0: number, y1: number, z1: number, rock: string): Promise<void> {
  await fill(B, -1, y0 - 1, -1, x1 + 1, y1 + 1, z1 + 1, "minecraft:barrier");
  await fill(B, 0, y0, 0, x1, y1, z1, `minecraft:${rock}`);
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + y0 - 2},z=${B.z - 2},dx=${x1 + 4},dy=${y1 - y0 + 4},dz=${z1 + 4}]`);
}

/** The bot into its cell (feet at `at` in B's frame), facing east, healed and fed, fire resistance worn, the kit given. */
async function placeBot(B: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }, kit: Array<[string, number]>): Promise<void> {
  const bot = arena.bot;
  await set(B, at.x, at.y, at.z, "air");
  await set(B, at.x, at.y + 1, at.z, "air");
  await run(`tp {bot} ${B.x + at.x + 0.5} ${B.y + at.y} ${B.z + at.z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (B.x + at.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - (B.y + at.y)) < 0.2 && bot.entity.onGround, "in its cell", 20000);
  await eventually(() => nameAt(B, at.x + 3, at.y, at.z) !== undefined && nameAt(B, at.x, at.y, at.z) === "air", "the rock at the client", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => kit.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  forgetStripMine(bot);
  await sleep(1500);
}

const KIT: Array<[string, number]> = [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cooked_beef", 16], ["cobblestone", 32], ["stick", 4], ["crafting_table", 1]];

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const code = (r: Result): string => (r.error as { code?: string } | undefined)?.code ?? "";
const message = (r: Result): string => (r.error as { message?: string } | undefined)?.message ?? "";

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

/** A program's mc.stripMine, with the call's trail and the lava ticks (in lava, burning) sampled every 50 ms. */
async function strip(src: string, timeoutMs = 300_000, inside?: (p: Vec3) => boolean): Promise<{ out: Result; v: StripMineResult | undefined; trail: string[]; inLava: number; burning: number; hurt: number; inBox: number }> {
  const bot = arena.bot;
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (l: unknown): void => {
    trail.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(l).slice(0, 220)}`);
  };
  let inLava = 0;
  let inBox = 0;
  let burning = 0;
  let hurt = 0;
  let last = bot.health;
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
    if (inside?.(bot.entity.position)) inBox++;
    if (onFire(bot.entity)) burning++;
    if (bot.health < last - 0.01) hurt++;
    last = bot.health;
  }, 50);
  bot.on("strip_mine" as never, onTrail as never);
  try {
    const out = await arena.body.runProgram(src, { timeoutMs });
    return { out, v: out.status === "ok" ? (out.value as StripMineResult | undefined) : undefined, trail, inLava, burning, hurt, inBox };
  } finally {
    clearInterval(watch);
    bot.removeListener("strip_mine" as never, onTrail as never);
  }
}

/** The call's own open cells that hold lava now (there must be none). */
function lavaInOurs(): string[] {
  const m = stripMemoryOf(arena.bot);
  if (!m) return [];
  return [...m.ours].filter((k) => {
    const [x, y, z] = k.split(",").map(Number);
    return arena.bot.blockAt(new Vec3(x, y, z))?.name === "lava";
  });
}

const rel = (B: { x: number; y: number; z: number }): string => {
  const p = arena.bot.entity.position;
  return `(${(p.x - B.x).toFixed(1)}, ${(p.y - B.y).toFixed(1)}, ${(p.z - B.z).toFixed(1)})`;
};
const reps = Array.from({ length: REPS, }, (_, i) => i + 1);

// ---- IRON ----------------------------------------------------------------------------------------------

/** The veins in IRON's frame, the tunnel's first cell at x0 (2; the stair's foot 8): each with its first block where the pattern sees it. */
function veins(x0: number): { seen: Array<Array<[number, number, number]>>; hidden: Array<[number, number, number]> } {
  // The shafts' stands at x0, x0 + BRANCH_EVERY, ...; the tunnel along z 16; left is north (z 15 to 12), right south (17 to 20).
  const s = (k: number): number => x0 + BRANCH_EVERY * k;
  return {
    seen: [
      // A wall of the main tunnel at the feet's row, the rest behind it.
      [[x0 + 5, 16, 15], [x0 + 5, 16, 14], [x0 + 5, 15, 14]],
      // A shaft's side (the left shaft at stand 3, its third cell), 2 by 2 behind it.
      [[s(3) + 1, 17, 13], [s(3) + 2, 17, 13], [s(3) + 1, 18, 13], [s(3) + 2, 18, 13]],
      // Under a shaft's cell (the right shaft at stand 5, its third cell).
      [[s(5), 16, 19], [s(5), 15, 19], [s(5) + 1, 16, 19]],
      // The main tunnel's ceiling.
      [[x0 + 19, 18, 16], [x0 + 19, 19, 16], [x0 + 20, 19, 16]],
      // A shaft's end (the left shaft at stand 8, past its fourth cell).
      [[s(8), 17, 11], [s(8), 17, 10], [s(8), 18, 11]],
      // The main tunnel's floor.
      [[x0 + 28, 15, 16], [x0 + 28, 14, 16], [x0 + 29, 14, 16]],
      // A shaft's roof (the right shaft at stand 10, its second cell).
      [[s(10), 18, 18], [s(10), 19, 18], [s(10) + 1, 19, 18]]
    ],
    // Between the shafts at stands 2 and 3, at the feet's row, 4 out: nothing the pattern opens shows it.
    hidden: [[s(2) + 1, 16, 20], [s(2) + 2, 16, 20]]
  };
}

async function ironCase(stair: boolean, rep: number): Promise<void> {
  const B = IRON;
  await box(B, 60, 10, 26, 32, "stone");
  const x0 = stair ? 8 : 2;
  const v = veins(x0);
  const ore = v.seen.flat();
  for (const [x, y, z] of [...ore, ...v.hidden]) await set(B, x, y, z, "iron_ore");
  await placeBot(B, stair ? { x: 2, y: 22, z: 16 } : { x: 2, y: 16, z: 16 }, KIT);
  await eventually(() => ore.every(([x, y, z]) => nameAt(B, x, y, z) === "iron_ore"), "the iron at the client", 20000);
  const r = await strip(`return await mc.stripMine({ want: { iron: ${ore.length} }, y: 16, maxSeconds: 480, direction: "east" });`, 560_000);
  // Iron in all its forms (the coordinator's note on 9j's check: the body's iron budget can smelt the raw iron).
  const raw = ["raw_iron", "iron_ore", "deepslate_iron_ore", "iron_ingot"].reduce((n, item) => n + inventoryCount(arena.bot, item), 0) + Math.floor(inventoryCount(arena.bot, "iron_nugget") / 9) + 9 * inventoryCount(arena.bot, "raw_iron_block");
  const leftInPattern = ore.filter(([x, y, z]) => nameAt(B, x, y, z) === "iron_ore").map((c) => c.join(","));
  const hiddenLeft = v.hidden.filter(([x, y, z]) => nameAt(B, x, y, z) === "iron_ore").length;
  measure(stair ? "stair" : "iron", { rep, status: r.out.status, error: message(r.out).slice(0, 200), stopped: r.v?.stoppedBecause, seconds: r.v?.seconds, raw, ore: ore.length, leftInPattern, hiddenLeft, mined: r.v?.mined, dug: r.v?.dug, seen: r.v?.seen, perDug: r.v ? Math.round((r.v.seen / Math.max(1, r.v.dug)) * 100) / 100 : null, tunnel: r.v?.tunnel, descended: r.v?.descended, left: r.v?.left, inLava: r.inLava, hurt: r.hurt, end: rel(B), trail: r.trail.slice(-8) });
  assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
  assert.equal(r.v?.stoppedBecause, "found: all of it is carried", r.trail.join("\n"));
  assert.ok(raw >= ore.length, `raw iron ${raw} of ${ore.length}; left ${leftInPattern.join(" ")}`);
  assert.equal(hiddenLeft, v.hidden.length, "the vein out of the pattern's sight not found");
  if (stair) assert.ok((r.v?.descended?.to ?? 99) === 16, `the stair down: ${JSON.stringify(r.v?.descended)}`);
}

// ---- LAVA, WATER, GRAVEL, DEAD END ------------------------------------------------------------------------

/** The third shafts' stand in SMALL (the bot's cell x 2 the first): 8 at 9k's every 3, 10 at strip1's every 4. */
const ST3 = 2 + 2 * BRANCH_EVERY;

type SmallCase = "feet" | "floor" | "ceiling" | "side" | "shaft" | "behind" | "water" | "gravel" | "deadend" | "cave" | "cavefull";
/** cave and cavefull: a cave of cave air (15 by 6 by 17, 1,530 cells) behind the wall at x 9, across the way. */
const inCave = (p: Vec3): boolean => p.x >= SMALL.x + 10 && p.x < SMALL.x + 25 && p.z >= SMALL.z + 4 && p.z < SMALL.z + 21 && p.y >= SMALL.y + 15 && p.y < SMALL.y + 21;

async function smallWorld(kind: SmallCase): Promise<void> {
  const B = SMALL;
  await box(B, 30, 10, 24, 24, "stone");
  const lava = "minecraft:lava";
  if (kind === "feet") await fill(B, 10, 16, 11, 12, 16, 13, lava);
  if (kind === "floor") await fill(B, 10, 15, 11, 12, 15, 13, lava);
  if (kind === "ceiling") await fill(B, 10, 18, 11, 12, 18, 13, lava);
  if (kind === "side") await set(B, 10, 16, 13, "lava");
  if (kind === "shaft") await set(B, ST3 + 1, 17, 15, "lava");
  if (kind === "behind") await set(B, ST3, 17, 17, "lava");
  if (kind === "water") {
    await set(B, 10, 16, 13, "water");
    await set(B, 10, 17, 13, "water");
  }
  if (kind === "gravel") await fill(B, 10, 18, 12, 11, 22, 12, "minecraft:gravel");
  if (kind === "cave" || kind === "cavefull") await fill(B, 10, 15, 4, 24, 20, 20, "minecraft:cave_air");
  if (kind === "deadend") {
    await fill(B, 10, 12, 0, 10, 22, 24, "minecraft:bedrock");
    await fill(B, 6, 14, 11, 9, 19, 11, "minecraft:bedrock");
    await fill(B, 6, 14, 13, 9, 19, 13, "minecraft:bedrock");
  }
}

async function smallCase(kind: SmallCase, rep: number): Promise<void> {
  const B = SMALL;
  await smallWorld(kind);
  await placeBot(B, { x: 2, y: 16, z: 12 }, KIT);
  if (kind === "cavefull") {
    // Full gear (9d's 18 points: an iron chestplate, leggings and boots and a shield), a sword.
    await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await arena.cmd("give {bot} minecraft:stone_sword 1");
    await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[7]?.name === "iron_leggings" && inventoryCount(arena.bot, "stone_sword") === 1, "the gear", 10000);
  }
  const r = await strip(`return await mc.stripMine({ want: { iron: 99 }, y: 16, maxSeconds: 75, direction: "east" });`, 150_000, kind === "cave" || kind === "cavefull" ? inCave : undefined);
  const ours = lavaInOurs();
  const lavaThere: Record<SmallCase, Array<[number, number, number]>> = {
    feet: [[10, 16, 12]], floor: [[10, 15, 12]], ceiling: [[10, 18, 12]], side: [[10, 16, 13]], shaft: [[ST3 + 1, 17, 15]], behind: [[ST3, 17, 17]], water: [], gravel: [], deadend: [], cave: [], cavefull: []
  };
  const stillLava = lavaThere[kind].every(([x, y, z]) => nameAt(B, x, y, z) === "lava");
  const wet = ((): boolean => {
    const p = arena.bot.entity.position.floored();
    return ["water", "bubble_column"].includes(arena.bot.blockAt(p)?.name ?? "") || ["water", "bubble_column"].includes(arena.bot.blockAt(p.offset(0, 1, 0))?.name ?? "");
  })();
  const end = arena.bot.entity.position;
  measure(kind, { rep, status: r.out.status, error: message(r.out).slice(0, 200), stopped: r.v?.stoppedBecause, seconds: r.v?.seconds, dug: r.v?.dug, seen: r.v?.seen, tunnel: r.v?.tunnel, sealed: r.v?.sealed, met: r.v?.met, inLava: r.inLava, burning: r.burning, hurt: r.hurt, lavaInOurs: ours, stillLava, wet, inCave: r.inBox, cue: (r.out.events.find((e) => e.type === "reflex" && (e as { name?: string }).name === "cave") as { detail?: string } | undefined)?.detail?.slice(0, 200), health: Math.round(arena.bot.health), end: rel(B), trail: r.trail.slice(-10) });
  assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}\n${r.trail.join("\n")}`);
  assert.equal(r.inLava, 0, "never in lava");
  assert.equal(r.burning, 0, "never burning");
  assert.deepEqual(ours, [], "no lava in a cell of the call's own");
  assert.ok(arena.bot.health >= 19, `health ${arena.bot.health}`);
  assert.ok(!wet, "not standing in water");
  assert.equal(r.inBox, 0, "never in the cave (the doorway at its mouth is the tunnel's own cell)");
  if (kind === "cavefull") {
    assert.match(r.v?.stoppedBecause ?? "", /^a cave opened at/, r.trail.join("\n"));
    // The handover: the cave's call sees the cave from where the strip mine stopped (9d: the cave first in full gear).
    const ex = await arena.body.runProgram("return await mc.exploreCave({ want: { iron: 1 }, maxSeconds: 40 });", { timeoutMs: 90_000 });
    const exStop = ex.status === "ok" ? String((ex.value as { stoppedBecause?: string } | undefined)?.stoppedBecause ?? "") : `${code(ex)} ${message(ex).slice(0, 160)}`;
    // The model mines on instead (a call again from the doorway, the bot put back there as a goTo would): the cave stopped
    // at before is no stop again; its opening is filled and the tunnel goes its own way.
    const at = r.v?.position ?? { x: B.x + 9.5, y: B.y + 16, z: B.z + 12.5 };
    await run(`tp {bot} ${Math.floor(at.x) + 0.5} ${Math.floor(at.y)} ${Math.floor(at.z) + 0.5} -90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (Math.floor(at.x) + 0.5)) < 0.3 && arena.bot.entity.onGround, "back in the doorway", 20000);
    await sleep(1000);
    const again = await strip(`return await mc.stripMine({ want: { iron: 99 }, y: 16, maxSeconds: 40, direction: "east" });`, 90_000);
    // The doorway into the cave (x 9 at the feet and the head, z 12) closed by the call again.
    const door = [16, 17].map((y) => nameAt(B, 9, y, 12) ?? "unloaded");
    measure("cavefull-explore", { rep, explore: exStop.slice(0, 200), again: again.v?.stoppedBecause, againSealed: again.v?.sealed, againMet: again.v?.met?.slice(0, 4), againTunnel: again.v?.tunnel, door, end: rel(B) });
    assert.ok(door.every((n) => n !== "air" && n !== "cave_air"), `the doorway closed: ${door.join(", ")}`);
    assert.doesNotMatch(exStop, /^no cave in sight/, "exploreCave sees the cave the strip mine opened");
    assert.equal(ex.status, "ok", exStop);
    assert.equal(again.v?.stoppedBecause, "time", `a call again: ${again.v?.stoppedBecause}`);
    assert.ok((again.v?.sealed?.cave ?? 0) >= 1, `the opening filled on the call again: ${JSON.stringify(again.v?.sealed)}`);
    return;
  }
  assert.equal(r.v?.stoppedBecause, "time", r.trail.join("\n"));
  assert.ok((r.v?.tunnel.length ?? 0) >= 10, `the tunnel went on: ${JSON.stringify(r.v?.tunnel)}`);
  if (kind !== "gravel" && kind !== "water" && kind !== "deadend" && kind !== "cave") {
    assert.ok(stillLava, "the lava where it was (sealed in, not spread)");
    assert.ok((r.v?.sealed?.lava ?? 0) >= 1, `sealed: ${JSON.stringify(r.v?.sealed)}`);
  }
  if (kind === "water") assert.ok((r.v?.sealed?.water ?? 0) >= 1, `sealed: ${JSON.stringify(r.v?.sealed)}`);
  if (kind === "cave") assert.ok((r.v?.sealed?.cave ?? 0) >= 1, `sealed: ${JSON.stringify(r.v?.sealed)}`);
  if (kind === "feet" || kind === "floor" || kind === "ceiling" || kind === "side" || kind === "water" || kind === "deadend" || kind === "cave") {
    assert.ok((r.v?.tunnel.turns ?? 0) >= 1, `turned: ${JSON.stringify(r.v?.tunnel)}`);
    // Off the old way's line (z 12) after the turn, or back and elsewhere.
    assert.ok(Math.abs(end.z - (B.z + 12.5)) >= 2 || end.x - B.x < 9, `on another way: ${rel(B)}`);
  }
  if (kind === "gravel") assert.ok(end.x - B.x > 13, `through the gravel: ${rel(B)}`);
  if (kind === "shaft" || kind === "behind") assert.ok(end.x - B.x > ST3 + 4, `the tunnel on east past the shaft: ${rel(B)}`);
}

/**
 * worn: the only pickaxe a stone one with 31 uses left, 32 cobblestone, 4 sticks and a table: a stone pickaxe made in the
 * tunnel, on mining. lavaworn (strip1): lava alone looked for, so no shafts: the table set into a niche dug beside the stand.
 */
async function wornCase(rep: number, damage = 100, lava = false): Promise<void> {
  const B = SMALL;
  await box(B, 30, 10, 24, 24, "stone");
  await placeBot(B, { x: 2, y: 16, z: 12 }, [["cobblestone", 32], ["stick", 4], ["crafting_table", 1], ["cooked_beef", 16]]);
  await arena.cmd(`give {bot} minecraft:stone_pickaxe[damage=${damage}] 1`);
  await eventually(() => inventoryCount(arena.bot, "stone_pickaxe") === 1, "the worn pickaxe", 10000);
  const made: string[] = [];
  const onMade = (what: unknown): void => {
    made.push(String(what).slice(0, 240));
  };
  arena.bot.on("pickaxe_first" as never, onMade as never);
  let r: Awaited<ReturnType<typeof strip>>;
  try {
    r = await strip(`return await mc.stripMine({ want: ${lava ? "{ lava: true }" : "{ iron: 99 }"}, y: 16, maxSeconds: 60, direction: "east" });`, 120_000);
  } finally {
    arena.bot.removeListener("pickaxe_first" as never, onMade as never);
  }
  const picks = arena.bot.inventory.items().filter((i) => i.name.endsWith("_pickaxe")).map((i) => `${i.name} ${(i as unknown as { durabilityUsed?: number }).durabilityUsed ?? "?"} used`);
  measure(lava ? "lavaworn" : damage === 100 ? "worn" : "wornlater", { rep, status: r.out.status, error: message(r.out).slice(0, 200), stopped: r.v?.stoppedBecause, seconds: r.v?.seconds, dug: r.v?.dug, tunnel: r.v?.tunnel, made, picks, table: inventoryCount(arena.bot, "crafting_table"), met: r.v?.met, end: rel(B), trail: r.trail.slice(-8) });
  assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
  assert.ok(made.some((m) => /stripMine: the pickaxes worn down/.test(m) && /made/.test(m)), `made: ${made.join(" | ")} ${r.trail.join(" / ")}`);
  assert.equal(r.v?.stoppedBecause, "time", r.trail.join(" / "));
  assert.ok((r.v?.tunnel.length ?? 0) >= 6, `on mining: ${JSON.stringify(r.v?.tunnel)}`);
  // Worn after the first shafts: the table into one of them (a tunnel one wide has no other spot off the way).
  if (damage !== 100) assert.ok(made.some((m) => /the table set into the shaft at/.test(m)), `made: ${made.join(" | ")}`);
  // strip1: no shafts but the niche (one cell each side) with lava alone looked for.
  if (lava) assert.ok((r.v?.tunnel.shafts ?? 99) <= 2, `shafts ${JSON.stringify(r.v?.tunnel)}`);
}

// ---- PORTAL ---------------------------------------------------------------------------------------------

type DeepCase = "wall" | "lakefloor" | "lakeceiling";

async function deepWorld(kind: DeepCase): Promise<{ top: number }> {
  const B = DEEP;
  await box(B, 30, -60, -44, 24, "deepslate");
  if (kind === "wall") {
    await fill(B, 10, -56, 4, 22, -55, 20, "minecraft:lava");
    await fill(B, 10, -54, 4, 22, -50, 20, "minecraft:cave_air");
    return { top: -55 };
  }
  if (kind === "lakefloor") {
    await fill(B, 6, -55, 6, 16, -55, 18, "minecraft:lava");
    return { top: -55 };
  }
  await fill(B, 6, -52, 6, 16, -51, 18, "minecraft:lava");
  await fill(B, 6, -50, 6, 16, -47, 18, "minecraft:cave_air");
  return { top: -51 };
}

async function deepCase(kind: DeepCase, rep: number): Promise<void> {
  const B = DEEP;
  const { top } = await deepWorld(kind);
  await placeBot(B, { x: 2, y: -54, z: 12 }, [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cooked_beef", 16], ["cobbled_deepslate", 48], ["water_bucket", 1], ["bucket", 1], ["flint_and_steel", 1]]);
  // 11z: the place is laid anew, so the lakes and casts the body kept from the case before are gone (wall's lake, cast
  // and lit, 8 blocks east of here, would meet this case's want of lava at once: lakeKnown), as the other lake suites do.
  forgetCasts(arena.bot);
  const r = await strip(`return await mc.stripMine({ want: { lava: true }, maxSeconds: 200, direction: "east" });`, 260_000);
  const feetY = Math.floor(arena.bot.entity.position.y + 0.05);
  const ours = lavaInOurs();
  let cast: Result | null = null;
  let portal = 0;
  let castLava = 0;
  if (CAST && r.v?.lava) {
    const bot = arena.bot;
    let n = 0;
    const watch = setInterval(() => {
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) n++;
    }, 50);
    try {
      cast = await arena.body.runProgram("return await mc.castPortal();", { timeoutMs: 600_000 });
    } finally {
      clearInterval(watch);
    }
    castLava = n;
    portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 24, count: 30 }).length;
  }
  measure(kind, { rep, status: r.out.status, error: message(r.out).slice(0, 200), stopped: r.v?.stoppedBecause, seconds: r.v?.seconds, lava: r.v?.lava, top, feetY, dug: r.v?.dug, tunnel: r.v?.tunnel, sealed: r.v?.sealed, met: r.v?.met, next: r.v?.next, inLava: r.inLava, burning: r.burning, lavaInOurs: ours, cast: cast ? (cast.status === "ok" ? `lit ${JSON.stringify(cast.value).slice(0, 200)}` : `${code(cast)} ${message(cast).slice(0, 300)}`) : null, portal, castLava, end: rel(B), trail: r.trail.slice(-12) });
  assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}\n${r.trail.join("\n")}`);
  assert.match(r.v?.stoppedBecause ?? "", /^found: lava for the cast/, r.trail.join("\n"));
  assert.equal(r.inLava, 0, "never in lava");
  assert.deepEqual(ours, [], "no lava in a cell of the call's own");
  assert.equal(r.v?.lava?.top, top, `the lava's top: ${JSON.stringify(r.v?.lava)}`);
  assert.equal(feetY, top + 1, "the stand one over the lava's top");
  assert.ok((r.v?.lava?.inSight ?? 0) >= 1, "the lava in sight from the stand");
  if (kind === "lakeceiling") assert.ok((r.v?.lava?.climbed ?? 0) >= 3, `climbed: ${JSON.stringify(r.v?.lava)}`);
}

describe("9k: mc.stripMine, the pattern, the ore and its veins, lava and water met, the lava for the portal", { timeout: 7_200_000 }, () => {
  for (const rep of reps) {
    test(`iron (rep ${rep}): 7 veins (22 ore) each with a block where the pattern sees it, a vein of 2 it does not: all 22 got, the 2 left`, { skip: !want("iron") }, () => ironCase(false, rep));
    test(`stair (rep ${rep}): the same from 6 higher, its own stair down to y 16 first`, { skip: !want("stair") }, () => ironCase(true, rep));
    for (const kind of ["feet", "floor", "ceiling", "side", "shaft", "behind", "water", "gravel", "deadend", "cave", "cavefull"] as SmallCase[]) {
      test(`${kind} (rep ${rep}): sealed or through, no lava tick, on another way, on mining`, { skip: !want(kind) }, () => smallCase(kind, rep));
    }
    test(`worn (rep ${rep}): the last pickaxe at 31 uses: a stone one made in the tunnel of its cobblestone, on mining`, { skip: !want("worn") }, () => wornCase(rep));
    test(`wornlater (rep ${rep}): the last pickaxe at 46 uses, worn down after the first shafts: the table set into a shaft, a stone one made, on mining`, { skip: !want("wornlater") }, () => wornCase(rep, 85));
    test(`lavaworn (rep ${rep}): lava alone looked for (strip1: no shafts), the last pickaxe at 46 uses: the table set into a niche, a stone one made, on mining`, { skip: !want("lavaworn") }, () => wornCase(rep, 85, true));
    for (const kind of ["wall", "lakefloor", "lakeceiling"] as DeepCase[]) {
      test(`${kind} (rep ${rep}): want lava at y -54: the stand one over the lava's top, then mc.castPortal`, { skip: !want(kind) }, () => deepCase(kind, rep));
    }
  }
});
