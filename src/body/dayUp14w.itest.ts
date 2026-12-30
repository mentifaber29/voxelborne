// Server test of round 14w (docs/phases/14w.md, dayUp.ts): the stronghold's walk from below ground. z14d-s4 (2026-11-30, the
// line d64ef2a1, server 4): after the night's ways below and mc.digDown 40, by day the legs of mc.findStronghold (a goTo to a
// column 160 blocks on, at any height) went down a cave and then stayed below, tunnels through deepslate and tuff, 570
// blocks in 33 minutes, where the surface took 620 in 15.
//
// A slab in the sky (stone 30 deep under 3 of dirt and the grass, 213 long west to east, 13 wide, barriers round it; nothing
// spawns), the bot at the east end of a tunnel at its bottom, 28 under the grass (the run's y 42 to 33 under a surface at 65
// to 70); the stronghold's start column set 600 east (strongholdSearch.ts noteStrongholdCorner: as if the eyes' lines had
// crossed there), so the search's legs go east, 160 at a time. The model's stand-in calls mc.findStronghold again whenever a
// call ends, for DAYUP14W_MS. Vanilla perception. Cases (DAYUP14W_CASES):
//  - "day": time 1000, the run's kit at 220 (two stone pickaxes, a stone sword, a shield, the iron chestplate and leggings,
//    cobblestone, food); the reflexes off (nothing about; the walk alone);
//  - "night": time 16000, the bot on the grass over the tunnel's end, three flights at night noted (the run's 217.49: go_below's
//    count), so the reflexes' way below digs its shaft and seals it first (nightBelow.ts goBelow, dayUp.ts noteWentBelow);
//    no boots (the run's broke at 216.6), the rest of the iron worn, 4 iron ingots, a crafting table, an iron and a stone
//    pickaxe, a water bucket, food; the reflexes on (the body makes the boots itself, earlyGear.ts); the stand-in's first call
//    once the way below has ended.
// Arms in turn (DAYUP14W_ARMS, "line,fix": dayUp.ts dayUpKnobs off, on; since rise1 its `deep` and `throws` with them), DAYUP14W_REPS each (2). Recorded per rep: every
// call's stage, stop and length, the search's steps, the seconds to the surface (the grass's level) and to the boots, the
// track every 5 s (the farthest east, the lowest and the highest), where it ended. Asserted (MEASURE=1: nothing): by day the
// fix at the surface within 120 s; at night the fix's first call stopped below, and it up once the boots were on.
// Run with: npm run test:file -- src/body/dayUp14w.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { dayUpKnobs, forgetWentBelow } from "./dayUp";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { noteNightFlights } from "./nightBelow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { forgetStronghold, noteStrongholdCorner } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const MEASURE = !!process.env.MEASURE;
const REPS = Number(process.env.DAYUP14W_REPS ?? 2);
const CASE_MS = Number(process.env.DAYUP14W_MS ?? 180_000);
type Arm = "line" | "fix";
const ARMS = (process.env.DAYUP14W_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "line" || a === "fix");
type Case = "day" | "night";
const CASES = (process.env.DAYUP14W_CASES ?? "day,night").split(",").map((c) => c.trim()).filter((c): c is Case => c === "day" || c === "night");

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The slab's origin: the grass's top at N.y - 1 (the surface's feet at N.y); x from W to E, z -HALF..HALF. */
const N = { x: -9600, y: 200, z: 9800 };
const W = -12;
const E = 200;
const HALF = 6;
const DEEP = 34;
/** The tunnel's floor: the bot's feet 28 under the surface's, at x 0, the tunnel west to x -10. */
const TUNNEL = -28;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const r1 = (v: number): number => Math.round(v * 10) / 10;

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

let forced = false;
/** The slab whole again each rep (the tunnels and the stairs of the rep before filled). */
async function slab(): Promise<void> {
  const lo = nat(W - 1, -DEEP - 1, -HALF - 1);
  const hi = nat(E + 1, 6, HALF + 1);
  if (!forced) {
    await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
    forced = true;
  }
  await h.run(`kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y},dz=${hi.z - lo.z}]`).catch(() => undefined);
  for (let x0 = W - 1; x0 <= E + 1; x0 += 40) {
    const x1 = Math.min(E + 1, x0 + 39);
    await fillSite(nat(x0, 0, -HALF - 1), nat(x1, 6, HALF + 1), "minecraft:air");
    await fillSite(nat(x0, -DEEP, -HALF), nat(x1, -5, HALF), "minecraft:stone");
    await fillSite(nat(x0, -4, -HALF), nat(x1, -2, HALF), "minecraft:dirt");
    await fillSite(nat(x0, -1, -HALF), nat(x1, -1, HALF), "minecraft:grass_block");
    await fillSite(nat(x0, -DEEP - 1, -HALF - 1), nat(x1, -DEEP - 1, HALF + 1), "minecraft:barrier");
    await fillSite(nat(x0, -DEEP, -HALF - 1), nat(x1, 6, -HALF - 1), "minecraft:barrier");
    await fillSite(nat(x0, -DEEP, HALF + 1), nat(x1, 6, HALF + 1), "minecraft:barrier");
  }
  await fillSite(nat(W - 1, -DEEP, -HALF), nat(W - 1, 6, HALF), "minecraft:barrier");
  await fillSite(nat(E + 1, -DEEP, -HALF), nat(E + 1, 6, HALF), "minecraft:barrier");
  await fillSite(nat(-10, TUNNEL, 0), nat(0, TUNNEL + 1, 0), "minecraft:air");
}

before(async () => {
  arena = await openArena("DayUp14wBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("tick unfreeze");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  Object.assign(dayUpKnobs, { legs: true, night: true, deep: true, throws: true });
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (forced) {
    const lo = nat(W - 1, -DEEP - 1, -HALF - 1);
    const hi = nat(E + 1, 6, HALF + 1);
    for (let x0 = W - 1; x0 <= E + 1; x0 += 40) await fillSite(nat(x0, -DEEP - 1, -HALF - 1), nat(Math.min(E + 1, x0 + 39), 6, HALF + 1), "minecraft:air").catch(() => undefined);
    await h.run(`forceload remove ${lo.x} ${lo.z} ${hi.x} ${hi.z}`).catch(() => undefined);
  }
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await sleep(300);
}

async function kit(kind: Case): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  if (kind === "night") await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const items: Array<[string, number]> =
    kind === "day"
      ? [["stone_sword", 1], ["stone_pickaxe", 2], ["cobblestone", 64], ["cooked_beef", 14], ["cooked_porkchop", 14], ["oak_planks", 10], ["stick", 16], ["crafting_table", 2]]
      : [["stone_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["iron_ingot", 4], ["crafting_table", 1], ["water_bucket", 1], ["cobblestone", 64], ["cooked_beef", 20], ["oak_planks", 16], ["stick", 8]];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "cobblestone") === 64, "the kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
}

async function scene(kind: Case): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await slab();
  await arena.cmd("weather clear");
  const start = nat(0, kind === "night" ? 0 : TUNNEL, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} -90 0`);
  // The client's view reaches 10 chunks: the slab's near part (its far end comes into view on the walk).
  await eventually(() => !!bot.blockAt(new Vec3(N.x + 48, N.y - 1, N.z)) && !!bot.blockAt(new Vec3(N.x + W, N.y - 1, N.z)), "the slab's chunks at the client", 60000);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on its spot", 15000);
  await eventually(() => h.nameAt(nat(0, TUNNEL - 1, 0)) === "stone" && h.nameAt(nat(48, -1, 0)) === "grass_block" && h.nameAt(nat(1, TUNNEL, 0)) === "stone", "the slab at the client", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await kit(kind);
  forgetCaution(bot);
  forgetStronghold(bot);
  forgetWentBelow(bot);
  noteNightFlights(bot, []);
  setPerception(bot, VANILLA);
  noteStrongholdCorner(bot, { x: N.x + 600 - 4, z: N.z - 4 });
  await arena.cmd(`time set ${kind === "day" ? 1000 : 16000}`);
  await eventually(() => Math.abs((bot.time.timeOfDay % 24000) - (kind === "day" ? 1000 : 16000)) < 300, "the time at the client", 5000);
  if (kind === "night") {
    const now = Date.now();
    noteNightFlights(bot, [now - 24_000, now - 15_000, now - 6_000]);
  }
}

interface Rep {
  kind: Case;
  arm: Arm;
  /** Seconds to the surface (the feet at the grass's level or over it), or null. */
  surfaceAt: number | null;
  bootsAt: number | null;
  east: number;
  lowest: number;
  end: string;
  calls: string[];
  lines: string[];
}

async function rep(kind: Case, arm: Arm): Promise<Rep> {
  const bot = arena.bot;
  await scene(kind);
  Object.assign(dayUpKnobs, arm === "fix" ? { legs: true, night: true, deep: true, throws: true } : { legs: false, night: false, deep: false, throws: false });
  const lines: string[] = [];
  const calls: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const local = (): { x: number; y: number; z: number } => ({ x: r1(bot.entity.position.x - N.x), y: r1(bot.entity.position.y - N.y), z: r1(bot.entity.position.z - N.z) });
  let surfaceAt: number | null = null;
  /** Below the grass once (the night case starts on it): the surface counts only after. */
  let wasBelow = kind === "day";
  let bootsAt: number | null = null;
  let east = 0;
  let lowest = kind === "day" ? TUNNEL : 0;
  const onStep = (line: string): void => {
    lines.push(`${stamp()} step at (${local().x}, ${local().y}, ${local().z}): ${String(line).slice(0, 400)}`);
  };
  const onReaction = (d: { name?: string; outcome?: string }): void => {
    if (d?.name && d.name !== "junk_out") lines.push(`${stamp()} reaction ${d.name}: ${(d.outcome ?? "").slice(0, 200)}`);
  };
  bot.on("stronghold_search" as never, onStep as never);
  bot.on("reaction_end" as never, onReaction as never);
  let watching = true;
  const watch = (async (): Promise<void> => {
    let lastSay = 0;
    while (watching) {
      const p = local();
      east = Math.max(east, p.x);
      lowest = Math.min(lowest, p.y);
      if (p.y <= -2) wasBelow = true;
      if (surfaceAt === null && wasBelow && p.y >= -0.2) surfaceAt = r1((Date.now() - t0) / 1000);
      if (bootsAt === null && bot.inventory.slots[8]?.name?.endsWith("_boots")) bootsAt = r1((Date.now() - t0) / 1000);
      if (Date.now() - lastSay >= 5000) {
        lastSay = Date.now();
        lines.push(`${stamp()} at (${p.x}, ${p.y}, ${p.z})${bot.inventory.slots[8] ? " boots on" : ""}`);
      }
      await sleep(200);
    }
  })();
  try {
    if (kind === "night") {
      // The way below first (the reflexes' go_below), its words whole; then the stand-in.
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "go_below"), "go_below's end", 90_000).catch(() => undefined);
      for (const e of arena.body.events.since(cursor)) if (e.type === "reflex" && e.name === "go_below") lines.push(`${stamp()} go_below: ${e.detail}`);
    }
    while (Date.now() - t0 < CASE_MS - 5000) {
      const left = Math.max(20, Math.floor((CASE_MS - (Date.now() - t0)) / 1000) - 2);
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${Math.min(left, 170)} });`, { timeoutMs: (Math.min(left, 170) + 15) * 1000 });
      const v = r.value as { stage?: string; stoppedBecause?: string } | undefined;
      calls.push(`${stamp()} ${r.status} after ${r1(r.durationMs / 1000)} s, stage ${v?.stage ?? "-"}${v?.stoppedBecause ? `, stopped: ${v.stoppedBecause.slice(0, 300)}` : ""}${r.status !== "ok" ? `: ${String(r.error?.message ?? "").slice(0, 200)}` : ""}`);
      // The model reads the stop and does something else a while (the night case: the body makes the boots meanwhile).
      await sleep(v?.stoppedBecause && v.stoppedBecause !== "time" ? 8000 : 1000);
    }
  } finally {
    watching = false;
    await watch;
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("reaction_end" as never, onReaction as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const p = local();
  return { kind, arm, surfaceAt, bootsAt, east: r1(east), lowest: r1(lowest), end: `(${p.x}, ${p.y}, ${p.z})`, calls, lines };
}

function summary(t: TestContext, reps: Rep[]): void {
  for (const kind of CASES) {
    for (const arm of ARMS) {
      const of = reps.filter((r) => r.kind === kind && r.arm === arm);
      if (!of.length) continue;
      t.diagnostic(`DAYUP14W SUMMARY ${kind} ${arm}: at the surface after ${of.map((r) => r.surfaceAt ?? "never").join(", ")} s, boots ${of.map((r) => r.bootsAt ?? "-").join(", ")}, farthest east ${of.map((r) => r.east).join(", ")}, lowest ${of.map((r) => r.lowest).join(", ")}, end ${of.map((r) => r.end).join(" ")}`);
    }
  }
}

test("14w drill: the stronghold's legs from a tunnel 28 under the grass, by day and at night after the way below, line against fix", { timeout: 90 * 60_000 }, async (t) => {
  const reps: Rep[] = [];
  for (const kind of CASES) {
    for (let i = 0; i < REPS; i++) {
      for (const arm of ARMS) {
        const r = await rep(kind, arm);
        reps.push(r);
        t.diagnostic(`DAYUP14W ${kind} ${arm} rep ${i + 1}: surface after ${r.surfaceAt ?? "never"} s, boots ${r.bootsAt ?? "-"}, farthest east ${r.east}, lowest ${r.lowest}, end ${r.end}`);
        for (const c of r.calls) t.diagnostic(`  call ${c}`);
        for (const l of r.lines) t.diagnostic(`  ${l}`);
      }
    }
  }
  summary(t, reps);
  if (MEASURE) return;
  for (const r of reps.filter((x) => x.arm === "fix")) {
    if (r.kind === "day") assert.ok(r.surfaceAt !== null && r.surfaceAt <= 120, `day fix: at the surface within 120 s (${r.surfaceAt})`);
    else {
      assert.match(r.calls[0] ?? "", /no leg from below at night/, "night fix: the first call stopped below");
      assert.ok(r.bootsAt !== null && r.surfaceAt !== null && r.surfaceAt >= r.bootsAt, `night fix: up once the boots were on (boots ${r.bootsAt}, surface ${r.surfaceAt})`);
    }
  }
});
