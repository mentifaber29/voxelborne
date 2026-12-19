// Server test of round 14w (docs/phases/14w.md, placeRoom.ts): the bed at night where no spot is free. z14d-s4 (2026-11-30,
// the line d64ef2a1, server 4), 216.4 and 217.1 min: night at the surface of a snowy plain, 3 white wool, 10 oak planks and 2
// crafting tables carried, no monster within 8; the `sleep` reflex refused twice, "no free spot on solid ground within 3
// blocks for the crafting_table, nor a niche to dig beside", and 21 s after the second refusal the third way below (go_below,
// three flights in 0.4 min). The owner (2026-11-30): "No room for a crafting table makes no sense and must
// not happen".
//
// A field in the sky (grass on dirt over stone, barriers round it, mob spawning off), the run's kit (the wool, the planks, the
// tables, two stone pickaxes, a stone sword, a shield, the iron chestplate and leggings), vanilla perception, the reflexes
// alone (no program), time 13000. Cases (BED14W_CASES, all by default):
//  - "snow": a snow layer on every cell of the field (the run's 216.4);
//  - "flights": the same, three flights at night noted (the run's 217.49: go_below's count) so that the way below is due;
//  - "well": no snow; the bot in a well one wide and two deep (the table goes into a niche; the bed has no two cells in a row);
//  - "ridge": a ridge one wide falling away one a block both ways for 3 and ending in cliffs, air east and west, its foot 13
//    under the peak (the owner's narrow ridge; no way down off it).
// Arms in turn (BED14W_ARMS, "line,fix": placeRoom.ts bedRoomKnobs all off, all on), BED14W_REPS each (2). Recorded per
// rep: the first of `sleep` and `go_below` to end, its words whole, the seconds to its end, the time of day after, where the
// bot ended. Asserted (MEASURE=1: nothing): every fix rep slept the night away.
// Run with: npx tsx tools/coordinator/lockrun.ts 9 "14w bed" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/bed14w.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { forgetBeds } from "./nightBed";
import { noteNightFlights } from "./nightBelow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { bedRoomKnobs } from "./placeRoom";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const MEASURE = !!process.env.MEASURE;
const REPS = Number(process.env.BED14W_REPS ?? 2);
const CASE_MS = Number(process.env.BED14W_MS ?? 80_000);
type Arm = "line" | "fix";
const ARMS = (process.env.BED14W_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "line" || a === "fix");
type Case = "snow" | "flights" | "well" | "ridge";
const CASES = (process.env.BED14W_CASES ?? "snow,flights,well,ridge").split(",").map((c) => c.trim()).filter((c): c is Case => ["snow", "flights", "well", "ridge"].includes(c));

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The field's origin (the grass's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: -9400, y: 140, z: 9400 };
const FIELD = 10;
/** The field's floor (stone) from here down to -7 for the flat cases; the ridge's foot. */
const FOOT = -14;
const HIGH = 6;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const r1 = (v: number): number => Math.round(v * 10) / 10;
const AREA = (() => {
  const a = nat(-FIELD - 1, FOOT - 1, -FIELD - 1);
  return `x=${a.x},y=${a.y},z=${a.z},dx=${2 * FIELD + 2},dy=${HIGH - FOOT + 3},dz=${2 * FIELD + 2}`;
})();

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
/** The field for a case, laid whole each rep (the room dug, the bed and the table left in it). */
async function field(kind: Case): Promise<void> {
  const F = FIELD + 1;
  if (!forced) {
    const a = nat(-F, FOOT - 1, -F);
    const b = nat(F, HIGH + 2, F);
    await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
    forced = true;
  }
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await fillSite(nat(-F, FOOT - 1, -F), nat(F, HIGH + 2, F), "minecraft:air");
  for (const [lo, hi] of [
    [nat(-F, FOOT - 1, -F), nat(-F, HIGH, F)],
    [nat(F, FOOT - 1, -F), nat(F, HIGH, F)],
    [nat(-F, FOOT - 1, -F), nat(F, HIGH, -F)],
    [nat(-F, FOOT - 1, F), nat(F, HIGH, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  if (kind === "ridge") {
    // The ridge's top block at y -1 - |z| for |z| up to 3 (the peak's at -1, the bot's feet at 0), dirt down to the foot's
    // stone at FOOT, cliffs at its ends; air east and west.
    await fillSite(nat(-FIELD, FOOT, -FIELD), nat(FIELD, FOOT, FIELD), "minecraft:stone");
    for (let z = -3; z <= 3; z++) await fillSite(nat(0, FOOT + 1, z), nat(0, -1 - Math.abs(z), z), "minecraft:dirt");
    return;
  }
  await fillSite(nat(-FIELD, -7, -FIELD), nat(FIELD, -6, FIELD), "minecraft:stone");
  await fillSite(nat(-FIELD, -5, -FIELD), nat(FIELD, -2, FIELD), "minecraft:dirt");
  await fillSite(nat(-FIELD, -1, -FIELD), nat(FIELD, -1, FIELD), "minecraft:grass_block");
  if (kind === "snow" || kind === "flights") await fillSite(nat(-FIELD, 0, -FIELD), nat(FIELD, 0, FIELD), "minecraft:snow[layers=1]");
  if (kind === "well") await fillSite(nat(0, -2, 0), nat(0, -1, 0), "minecraft:air");
}

before(async () => {
  arena = await openArena("Bed14wBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("tick unfreeze");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  Object.assign(bedRoomKnobs, { thin: true, dig: true, first: true });
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (forced) {
    const F = FIELD + 1;
    await fillSite(nat(-F, FOOT - 1, -F), nat(F, HIGH + 2, F), "minecraft:air").catch(() => undefined);
    const a = nat(-F, FOOT - 1, -F);
    const b = nat(F, HIGH + 2, F);
    await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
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
  if (bot.wake && bot.isSleeping) await bot.wake().catch(() => undefined);
  await sleep(300);
}

/** z14d-s4's kit at 216.4 min, for what the bed and the room touch: the wool, the planks, the tables, the tools, the armour worn. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const items: Array<[string, number]> = [["stone_sword", 1], ["stone_pickaxe", 2], ["white_wool", 3], ["oak_planks", 10], ["crafting_table", 2], ["cobblestone", 64], ["cooked_beef", 14], ["oak_log", 12], ["stick", 16]];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "white_wool") === 3, "the kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
}

const START: Record<Case, [number, number, number]> = { snow: [0, 0, 0], flights: [0, 0, 0], well: [0, -2, 0], ridge: [0, 0, 0] };

async function scene(kind: Case): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await arena.cmd("time set 6000");
  await field(kind);
  await arena.cmd("weather clear");
  const [sx, sy, sz] = START[kind];
  const start = nat(sx, sy, sz);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} -90 0`);
  await eventually(() => !!bot.blockAt(new Vec3(N.x - FIELD, N.y + FOOT, N.z + FIELD)) && !!bot.blockAt(new Vec3(N.x + FIELD, N.y + FOOT, N.z - FIELD)), "the field's chunks at the client", 30000);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on its spot", 15000);
  const top = kind === "ridge" ? "dirt" : kind === "well" ? "air" : "snow";
  await eventually(() => h.nameAt(nat(0, kind === "well" ? -1 : kind === "ridge" ? -1 : 0, 0)) === top && h.nameAt(nat(FIELD, kind === "ridge" ? FOOT : -6, FIELD)) === "stone", "the field at the client", 15000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await kit();
  forgetCaution(bot);
  forgetBeds(bot);
  setPerception(bot, VANILLA);
  await arena.cmd("time set 13000");
  await eventually(() => Math.abs((bot.time.timeOfDay % 24000) - 13000) < 300, "the night at the client", 5000);
  const now = Date.now();
  noteNightFlights(bot, kind === "flights" ? [now - 24_000, now - 15_000, now - 6_000] : []);
}

interface Rep {
  kind: Case;
  arm: Arm;
  first: string;
  slept: boolean;
  wentBelow: boolean;
  seconds: number;
  timeAfter: number;
  end: string;
  lines: string[];
}

async function rep(kind: Case, arm: Arm): Promise<Rep> {
  const bot = arena.bot;
  await scene(kind);
  Object.assign(bedRoomKnobs, arm === "fix" ? { thin: true, dig: true, first: true } : { thin: false, dig: false, first: false });
  const lines: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  let ended: { name: string; outcome: string } | null = null;
  const onStart = (d: { name?: string; why?: string }): void => {
    lines.push(`${stamp()} start ${d?.name}: ${(d?.why ?? "").slice(0, 200)}`);
  };
  const onEnd = (d: { name?: string; outcome?: string }): void => {
    lines.push(`${stamp()} end ${d?.name}: ${d?.outcome ?? ""}`);
    if (!ended && (d?.name === "sleep" || d?.name === "go_below")) ended = { name: d.name, outcome: d.outcome ?? "" };
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  const cursor = arena.body.events.cursor();
  let seconds = 0;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < CASE_MS && !ended) await sleep(100);
    seconds = r1((Date.now() - t0) / 1000);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  await sleep(1500);
  let first = "none";
  let words = "";
  for (const e of arena.body.events.since(cursor)) {
    if (e.type !== "reflex" || (e.name !== "sleep" && e.name !== "go_below")) continue;
    if (first === "none") {
      first = e.name;
      words = e.detail;
    }
  }
  const e = ended as { name: string; outcome: string } | null;
  const outcome = words || e?.outcome || "";
  lines.push(`  words ${first}: ${outcome}`);
  const p = bot.entity.position;
  const time = bot.time.timeOfDay % 24000;
  return { kind, arm, first, slept: first === "sleep" && /night skipped/.test(outcome), wentBelow: first === "go_below", seconds, timeAfter: time, end: `(${r1(p.x - N.x)}, ${r1(p.y - N.y)}, ${r1(p.z - N.z)})`, lines };
}

function summary(t: TestContext, reps: Rep[]): void {
  for (const kind of CASES) {
    for (const arm of ARMS) {
      const of = reps.filter((r) => r.kind === kind && r.arm === arm);
      if (!of.length) continue;
      t.diagnostic(`BED14W SUMMARY ${kind} ${arm}: slept ${of.filter((r) => r.slept).length}/${of.length}, below ${of.filter((r) => r.wentBelow).length}/${of.length}, seconds ${of.map((r) => r.seconds).join(", ")}, time after ${of.map((r) => r.timeAfter).join(", ")}, end ${of.map((r) => r.end).join(" ")}`);
    }
  }
}

test("14w drill: the bed at night where no spot is free (snow, the way below due, a well, a narrow ridge), line against fix", { timeout: 60 * 60_000 }, async (t) => {
  const reps: Rep[] = [];
  for (const kind of CASES) {
    for (let i = 0; i < REPS; i++) {
      for (const arm of ARMS) {
        const r = await rep(kind, arm);
        reps.push(r);
        t.diagnostic(`BED14W ${kind} ${arm} rep ${i + 1}: first ${r.first}, slept ${r.slept}, ${r.seconds} s, time after ${r.timeAfter}, end ${r.end}`);
        for (const l of r.lines) t.diagnostic(`  ${l}`);
      }
    }
  }
  summary(t, reps);
  if (!MEASURE) for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.slept, `${r.kind} fix: slept (${r.first}: ${r.lines.at(-1)})`);
});
