// 11z on the server: a lava lake the eyes kept meets a want of lava, and the observation names it before the cast's
// buckets. The owner (2026-11-27), watching z11f-s5 (server 5): the bot had seen a big lava lake right
// beside it at the surface while gathering food and later went deep down into the rock again to dig for lava lakes; at
// least the first lake it should remember. The body had kept it (lava_lake_seen at 2.1 min, 16 still lava, fit for a
// room); the LAVA LAKE line came only with both buckets carried (it had a water bucket and 1 iron ingot), and at 49.8 min
// the model called mc.stripMine({ want: { lava: true } }) 37 blocks from that lake.
//
// The place (a barrier shell round it, natural spawning off while the file runs), the vanilla perception profile: a
// box of stone at y 30..44 (x 16000..16070, z 16000..16024); a cavern (x 44..66, y 36..42, z 2..22) with a lava lake of
// 7 by 9 in its floor (x 52..58, z 8..16, at y 35) and iron ore in its far walls; a corridor one wide and two high from
// the cavern west (z 12) to x 20, north to z 6 and west to x 4 (the lake out of sight from its end); deepslate iron ore
// in the rock south of the corridor's west end. The place is built again before each case. First the bot stands at
// the cavern's west edge until the eyes keep the lake and judge it fit; then, by the case (LAKE11Z picks them):
//  - line: at the corridor's west end (about 50 off the lake) with z11f-s5's kit (a water bucket, 1 iron ingot): the LAVA
//    LAKE line in the observation names the lake and what the cast still needs;
//  - strip: mc.stripMine({ want: { lava: true } }) there: back at once with the lake, nothing dug, the bot where it was;
//  - cave: mc.exploreCave({ want: { lava: true } }) there, out of gear: back at once with the lake (a want met, before
//    the gear's gate);
//  - stripiron: mc.stripMine({ want: { iron: 3, lava: true }, y: 36, direction: "south" }) there: the lava counted as
//    found, the tunnel on for the iron alone until 3 raw iron are carried; the lake in the result;
//  - caveiron: mc.exploreCave({ want: { iron: 2, lava: true } }) in the cavern in full gear: on for the iron of its walls,
//    not stopped at the lake; the lake in the result;
//  - control: the lake forgotten, mc.stripMine({ want: { lava: true }, y: 36, direction: "south", maxSeconds: 20 }):
//    no want met, the call digs (as on the line).
// Needs a running server (MC_SERVER, under lockrun). LAKE11Z_REPS repeats each; LAKE11Z_LOG appends the MEASURE lines.
// Run with: npx tsx tools/coordinator/lockrun.ts N "11z lakes" --limit 40 -- npx tsx --test --test-concurrency=1 src/body/lakeWant11z.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCasts } from "./castMemory";
import type { ExploreCaveResult } from "./caves";
import { ironReserveKnobs } from "./ironBudget";
import { inventoryCount } from "./items";
import { forgetLavaLakes, lakeBook } from "./lavaLakes";
import { OPEN, VANILLA, observeAs, setPerception } from "./perception";
import { forgetStripMine, type StripMineResult } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { iron1Knobs } from "./ironReserve";

// iron1: this file measures the lava search's lakes, not the iron reserve: the top-up before the lava search (ironTopUp.ts) off.
iron1Knobs.topUp = false;

const ALL = "line,strip,cave,stripiron,caveiron,control";
const ONLY = (process.env.LAKE11Z ?? ALL).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.LAKE11Z_REPS ?? 1));
const LOG = process.env.LAKE11Z_LOG ?? "";

let arena: Arena;
const B = { x: 16000, y: 0, z: 16000 };
const START = { x: 6, y: 36, z: 6 };
const EDGE = { x: 45, y: 36, z: 12 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Lake11zBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 74} ${B.z + 28}`);
});

beforeEach(async () => {
  await build();
  forgetCasts(arena.bot);
  forgetLavaLakes(arena.bot);
  forgetStripMine(arena.bot);
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`forceload remove ${B.x - 4} ${B.z - 4} ${B.x + 74} ${B.z + 28}`).catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

/** A fill in B's frame, sliced along x to the command's limit, tried again while the chunks load. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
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
const set = (x: number, y: number, z: number, block: string): Promise<void> => fill(x, y, z, x, y, z, `minecraft:${block}`);

/** The stone box in its barrier shell, the cavern and its lake, the corridor, the ores. */
async function build(): Promise<void> {
  await fill(-1, 29, -1, 71, 45, 25, "minecraft:barrier");
  await fill(0, 30, 0, 70, 44, 24, "minecraft:stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 28},z=${B.z - 2},dx=74,dy=18,dz=28]`);
  await fill(44, 36, 2, 66, 42, 22, "minecraft:air");
  await fill(52, 35, 8, 58, 35, 16, "minecraft:lava");
  await fill(20, 36, 12, 43, 37, 12, "minecraft:air");
  await fill(20, 36, 6, 20, 37, 11, "minecraft:air");
  await fill(4, 36, 6, 19, 37, 6, "minecraft:air");
  // The cavern's iron: two ores in its far wall, one in its north wall.
  await set(67, 37, 4, "iron_ore");
  await set(67, 37, 20, "iron_ore");
  await set(60, 37, 1, "iron_ore");
  // The strip mine's iron south of the corridor's west end: in the main tunnel's walls (x 5 and 7) and a shaft's end.
  await set(7, 36, 9, "deepslate_iron_ore");
  await set(5, 37, 12, "deepslate_iron_ore");
  await set(7, 36, 15, "deepslate_iron_ore");
  await set(10, 37, 12, "deepslate_iron_ore");
}

/** The bot to `at` (B's frame), facing `yaw`, healed and fed, the kit given (the old one cleared), fire resistance worn. */
async function placeBot(at: { x: number; y: number; z: number }, kit: Array<[string, number]>, yaw = -90): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${B.x + at.x + 0.5} ${B.y + at.y} ${B.z + at.z + 0.5} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(B.x + at.x + 0.5, B.y + at.y, B.z + at.z + 0.5)) < 0.6 && bot.entity.onGround, "in place", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => kit.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  forgetStripMine(bot);
  await sleep(1200);
}

/** The cast's kit as z11f-s5 had it at 49.8 min: a water bucket, 1 iron ingot; with the miner's tools and food. */
const Z11F: Array<[string, number]> = [["water_bucket", 1], ["iron_ingot", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cooked_beef", 16], ["cobblestone", 64]];
const GEAR: Array<[string, number]> = [...Z11F, ["iron_sword", 1], ["shield", 1]];

/** The lake kept and judged fit: the bot at the cavern's west edge, the lake in sight, until the book holds it. */
async function keepLake(): Promise<void> {
  forgetLavaLakes(arena.bot);
  await placeBot(EDGE, Z11F);
  await eventually(() => lakeBook(arena.bot).lakes.some((l) => l.fit), "the lake kept and judged fit", 30000);
}

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const message = (r: Result): string => (r.error as { message?: string } | undefined)?.message ?? "";

/** A program, with the strip mine's and the cave's trail, the lava ticks, the way walked. */
async function call<T>(src: string, timeoutMs: number): Promise<{ out: Result; v: T | undefined; trail: string[]; inLava: number; walked: number; ms: number }> {
  const bot = arena.bot;
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (l: unknown): void => {
    trail.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(l).slice(0, 200)}`);
  };
  let inLava = 0;
  let walked = 0;
  let last = bot.entity.position.clone();
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
    const p = bot.entity.position;
    if (p.distanceTo(last) < 8) walked += p.distanceTo(last);
    last = p.clone();
  }, 100);
  bot.on("strip_mine" as never, onTrail as never);
  bot.on("cave_explore" as never, onTrail as never);
  try {
    const out = await arena.body.runProgram(src, { timeoutMs });
    return { out, v: out.status === "ok" ? (out.value as T | undefined) : undefined, trail, inLava, walked: Math.round(walked * 10) / 10, ms: Date.now() - t0 };
  } finally {
    clearInterval(watch);
    bot.removeListener("strip_mine" as never, onTrail as never);
    bot.removeListener("cave_explore" as never, onTrail as never);
  }
}

const rel = (): string => {
  const p = arena.bot.entity.position;
  return `(${(p.x - B.x).toFixed(1)}, ${(p.y - B.y).toFixed(1)}, ${(p.z - B.z).toFixed(1)})`;
};

for (let rep = 1; rep <= REPS; rep++) {
  test(`line ${rep}: the LAVA LAKE line before the buckets (a water bucket, 1 iron ingot), about 50 off the lake`, { skip: !want("line") }, async () => {
    await keepLake();
    await placeBot(START, Z11F);
    const line = (observeAs(arena.bot) as { castPlace?: string }).castPlace ?? "";
    measure("line", { rep, line });
    assert.match(line, /^LAVA LAKE seen: \(\d+, 35, \d+\), \d+ still lava seen, fit for the cast \((an edge to cast at|a room beside it)\), \d+ blocks east of here; mc\.castPortal\(\) goes there itself when no lake fit for it is in sight/);
    // 12a (the owner's word: one water bucket does the whole cast): z11f-s5's water bucket is the cast's whole bucket, so
    // castMissing names no bucket and the line no "the cast still needs".
    assert.match(line, /; mc\.castPortal\(\) goes there itself when no lake fit for it is in sight\.$/);
  });

  test(`strip ${rep}: mc.stripMine({ want: { lava: true } }) with the lake kept: back at once, nothing dug`, { skip: !want("strip") }, async () => {
    await keepLake();
    await placeBot(START, Z11F);
    const from = arena.bot.entity.position.clone();
    const r = await call<StripMineResult>("return await mc.stripMine({ want: { lava: true } });", 60_000);
    measure("strip", { rep, status: r.out.status, error: message(r.out).slice(0, 200), ms: r.ms, stopped: r.v?.stoppedBecause, next: r.v?.next, lakeKnown: r.v?.lakeKnown, dug: r.v?.dug, seconds: r.v?.seconds, moved: Math.round(arena.bot.entity.position.distanceTo(from) * 10) / 10, end: rel(), trail: r.trail.slice(-4) });
    assert.equal(r.out.status, "ok", message(r.out));
    assert.match(r.v?.stoppedBecause ?? "", /^found: a lava lake seen before, \(\d+, 35, \d+\), \d+ still lava seen, fit for the cast/);
    assert.match(r.v?.next ?? "", /mc\.castPortal\(\) goes to that lake itself and casts there/);
    assert.ok((r.v?.lakeKnown?.distance ?? 0) >= 40 && (r.v?.lakeKnown?.distance ?? 999) <= 60, JSON.stringify(r.v?.lakeKnown));
    assert.equal(r.v?.dug, 0);
    assert.ok(r.ms < 5000, `${r.ms} ms`);
    assert.ok(arena.bot.entity.position.distanceTo(from) < 1, "the bot where it was");
  });

  test(`cave ${rep}: mc.exploreCave({ want: { lava: true } }) with the lake kept, out of gear: back at once, before the gear's gate`, { skip: !want("cave") }, async () => {
    await keepLake();
    await placeBot(START, Z11F);
    const r = await call<ExploreCaveResult>("return await mc.exploreCave({ want: { lava: true } });", 60_000);
    measure("cave", { rep, status: r.out.status, error: message(r.out).slice(0, 200), ms: r.ms, stopped: r.v?.stoppedBecause, next: r.v?.next, lakeKnown: r.v?.lakeKnown, walked: r.walked, end: rel() });
    assert.equal(r.out.status, "ok", message(r.out));
    assert.match(r.v?.stoppedBecause ?? "", /^found: a lava lake seen before/);
    assert.ok(r.v?.lakeKnown, "the lake in the result");
    assert.ok(r.ms < 5000, `${r.ms} ms`);
  });

  // old2 (docs/phases/old2.md): 14s2's iron floor (stripMine.ts withIronFloor, ironBudget.ts ironWantFloor: the owner's word of
  // 2026-11-30, iron asked is mined on to the kit's iron and the reserve) raises this call's 3 to 39 with z11f-s5's kit, and the
  // rock south of the corridor holds the case's few ores. 11z's case is the lake counted and the call on for the ore alone, not
  // the floor's amount, so the floor is off here, as stripMine9k.itest.ts has it (STRIP9K_FLOOR); LAKE11Z_FLOOR=on keeps it.
  test(`stripiron ${rep}: mc.stripMine({ want: { iron: 3, lava: true } }) with the lake kept: the lava counted, on for the iron alone`, { skip: !want("stripiron") }, async (t) => {
    await keepLake();
    await placeBot(START, Z11F, 0);
    const floorWas = ironReserveKnobs.mine;
    ironReserveKnobs.mine = (process.env.LAKE11Z_FLOOR ?? "off") === "on";
    t.after(() => {
      ironReserveKnobs.mine = floorWas;
    });
    const r = await call<StripMineResult>('return await mc.stripMine({ want: { iron: 3, lava: true }, y: 36, direction: "south", maxSeconds: 240 });', 300_000);
    const raw = inventoryCount(arena.bot, "raw_iron");
    measure("stripiron", { rep, status: r.out.status, error: message(r.out).slice(0, 200), seconds: r.v?.seconds, stopped: r.v?.stoppedBecause, short: r.v?.short, got: r.v?.got, mined: r.v?.mined, lakeKnown: r.v?.lakeKnown, lava: r.v?.lava, dug: r.v?.dug, tunnel: r.v?.tunnel, next: r.v?.next, inLava: r.inLava, end: rel(), trail: r.trail.slice(0, 2).concat(r.trail.slice(-6)) });
    assert.equal(r.out.status, "ok", message(r.out));
    assert.ok(r.trail.some((l) => /lava for the cast: a lava lake seen before, .*: counted as found, on for iron 0 of 3/.test(l)), r.trail.join("\n"));
    assert.equal(r.v?.stoppedBecause, "found: all of it is carried");
    assert.ok(raw >= 3, `raw iron ${raw}`);
    assert.deepEqual(r.v?.short, []);
    assert.ok(r.v?.lakeKnown, "the lake in the result");
    assert.equal(r.v?.lava, undefined, "no lava found by digging");
    assert.match(r.v?.next ?? "", /; lava for the cast: a lava lake seen before, .*mc\.castPortal\(\) goes to that lake itself/);
    assert.equal(r.inLava, 0);
  });

  test(`caveiron ${rep}: mc.exploreCave({ want: { iron: 2, lava: true } }) in the cavern in full gear, the lake kept: on for the iron, not stopped at the lake`, { skip: !want("caveiron") }, async () => {
    await keepLake();
    await placeBot(EDGE, GEAR);
    for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
    await sleep(800);
    const r = await call<ExploreCaveResult>("return await mc.exploreCave({ want: { iron: 2, lava: true }, maxSeconds: 200 });", 260_000);
    const raw = inventoryCount(arena.bot, "raw_iron");
    measure("caveiron", { rep, status: r.out.status, error: message(r.out).slice(0, 200), seconds: r.v?.seconds, stopped: r.v?.stoppedBecause, short: r.v?.short, got: r.v?.got, lakeKnown: r.v?.lakeKnown, lava: r.v?.lava, walked: r.walked, next: r.v?.next, inLava: r.inLava, end: rel(), trail: r.trail.slice(0, 2).concat(r.trail.slice(-6)) });
    assert.equal(r.out.status, "ok", message(r.out));
    assert.ok(r.trail.some((l) => /lava for the cast: a lava lake seen before, .*: counted as found, on for iron 0 of 2/.test(l)), r.trail.join("\n"));
    assert.equal(r.v?.stoppedBecause, "found: all of it is carried");
    assert.ok(raw >= 2, `raw iron ${raw}`);
    assert.ok(r.v?.lakeKnown, "the lake in the result");
    assert.equal(r.inLava, 0);
  });

  test(`control ${rep}: the lake forgotten, mc.stripMine({ want: { lava: true } }): no want met, the call digs`, { skip: !want("control") }, async () => {
    await placeBot(START, Z11F, 0);
    forgetLavaLakes(arena.bot);
    const r = await call<StripMineResult>('return await mc.stripMine({ want: { lava: true }, y: 36, direction: "south", maxSeconds: 20 });', 90_000);
    measure("control", { rep, status: r.out.status, error: message(r.out).slice(0, 200), seconds: r.v?.seconds, stopped: r.v?.stoppedBecause, short: r.v?.short, lakeKnown: r.v?.lakeKnown, dug: r.v?.dug, end: rel() });
    assert.equal(r.out.status, "ok", message(r.out));
    assert.equal(r.v?.lakeKnown, undefined);
    assert.ok((r.v?.dug ?? 0) > 0, "dug");
    assert.ok((r.v?.short ?? []).includes("a lava lake for the cast"));
  });
}
