// Round 9w on the server: the ore search by hand (oreSearch.ts), in built rock at y 16, the vanilla perception profile.
// The owner (2026-11-24, watching z9v-s6): when the bot looks for ore it uses mc.stripMine only, not a room
// dug round itself with mc.collect("stone", N), not its own mc.mine / mc.blockAt tunnel loops.
//
// The place (x 16000.., z 16000..; a barrier shell, natural spawning off while the file runs): stone x 0..40,
// y 10..24, z 0..20, the bot in its cell (2, 16, 10) facing east, a stone pickaxe or two. The plan's step is set as the
// brain sets it (setTaskStep): z9v-s6's "Prepare survival kit and mine iron, coal, and materials for a safe Nether trip".
// By the case (ORE9W names them):
//   collect30: 128 cobblestone carried, z9v-s6's program of 22.9 min (mc.collect("stone", 30) in a try that throws on
//              anything but not_found): refused with mc.stripMine named, no block dug (the line: the room dug, counted);
//   collect3:  no cobblestone: mc.collect("stone", 3) digs 3 (the early game's stone tools);
//   nostep:    128 cobblestone, no step (no brain): mc.collect("stone", 3) digs 3;
//   buildstep: 128 cobblestone, the step "Build a stone wall round the base": mc.collect("stone", 3) digs 3;
//   netherrack: 128 cobblestone, the ore step: mc.collect("netherrack", 3) of netherrack in the cell's walls digs 3;
//   strip:     128 cobblestone, the ore step: mc.stripMine({ want: { iron: 3 } }) with a vein of 3 in the tunnel's wall
//              takes it (the call is the body's own: no refusal, no note);
//   mineloop:  128 cobblestone, the ore step: z9v-s6's own tunnel loop of mc.mine (8 cells along x, head and feet, a goTo
//              after each pair; a cell the walk opened first is skipped, as in z9v-s6's): the 8 cells dug, the loop not
//              cut, one "ore_search" line in the program's events at the 6th mc.mine of rock (the line: none);
//   doorway:   128 cobblestone, the ore step: mc.mine of a doorway (2 cells) and of an iron ore beside the bot: dug, no note.
// On the line (80b92ec: no oreSearch.ts) the file runs as it is and only measures (LINE in its MEASURE lines).
// Needs a running server (MC_SERVER, under lockrun). ORE9W=collect30,... picks cases (default all); ORE9W_REPS repeats
// each; ORE9W_LOG appends the MEASURE lines to a file.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "9w ore search" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/oreSearch9w.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { BodyEvent } from "./events";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStripMine } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type OreModule = typeof import("./oreSearch");

const ALL = "collect30,collect3,nostep,buildstep,netherrack,strip,mineloop,doorway";
const ONLY = (process.env.ORE9W ?? ALL).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.ORE9W_REPS ?? 1);
const LOG = process.env.ORE9W_LOG ?? "";

const STEP = "Prepare survival kit and mine iron, coal, and materials for a safe Nether trip";
const B = { x: 16000, y: 0, z: 16000 };
const AT = { x: 2, y: 16, z: 10 };

let arena: Arena;
let ore: OreModule | null = null;
let LINE = true;

const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  ore = await import("./oreSearch").catch(() => null);
  LINE = ore === null;
  arena = await openArena("OreSearchBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 44} ${B.z + 24}`);
});

after(async () => {
  ore?.setTaskStep(arena.bot, null);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`forceload remove ${B.x - 4} ${B.z - 4} ${B.x + 44} ${B.z + 24}`).catch(() => undefined);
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
const nameAt = (x: number, y: number, z: number): string | undefined => arena.bot.blockAt(new Vec3(B.x + x, B.y + y, B.z + z))?.name;

/** The rock anew with its shell, the bot in its cell facing east, healed and fed, the kit given, the step set (null: none). */
async function setUp(kit: Array<[string, number]>, step: string | null, extra: Array<[number, number, number, string]> = []): Promise<void> {
  const bot = arena.bot;
  await fill(-1, 9, -1, 41, 25, 21, "minecraft:barrier");
  await fill(0, 10, 0, 40, 24, 20, "minecraft:stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 8},z=${B.z - 2},dx=44,dy=18,dz=24]`);
  for (const [x, y, z, block] of extra) await set(x, y, z, block);
  await set(AT.x, AT.y, AT.z, "air");
  await set(AT.x, AT.y + 1, AT.z, "air");
  await run(`tp {bot} ${B.x + AT.x + 0.5} ${B.y + AT.y} ${B.z + AT.z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (B.x + AT.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - (B.y + AT.y)) < 0.2 && bot.entity.onGround, "in its cell", 20000);
  await eventually(() => nameAt(AT.x + 3, AT.y, AT.z) === "stone" && nameAt(AT.x, AT.y, AT.z) === "air" && extra.every(([x, y, z, b]) => nameAt(x, y, z) === b), "the rock at the client", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => kit.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  forgetStripMine(bot);
  ore?.setTaskStep(bot, step === null ? null : () => step);
  await sleep(1000);
}

/** The cells of the rock that are air now (the bot's own cell is 2). */
function airInRock(): number {
  let n = 0;
  for (let x = 0; x <= 40; x++) for (let y = 10; y <= 24; y++) for (let z = 0; z <= 20; z++) if (nameAt(x, y, z) === "air") n++;
  return n;
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const code = (r: Result): string => (r.error as { code?: string } | undefined)?.code ?? "";
const message = (r: Result): string => (r.error as { message?: string } | undefined)?.message ?? "";
const notes = (r: Result): string[] => r.events.flatMap((e: BodyEvent) => (e.type === "reflex" && e.name === "ore_search" ? [e.detail] : []));

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify({ build: LINE ? "LINE" : "FIX", ...fields })}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

/** A program through the body, as the brain runs it: its time, the rock's cells dug, the cobblestone got, its mc.mine and mc.collect calls (api.ts's mc_dig). */
async function program(src: string, timeoutMs = 180_000): Promise<{ out: Result; seconds: number; air: number; cobble: number; digs: Array<{ call: string; block?: string; error?: string }> }> {
  const before = inventoryCount(arena.bot, "cobblestone");
  const digs: Array<{ call: string; block?: string; error?: string }> = [];
  const onDig = (d: { call: string; block?: string; error?: string }): void => {
    digs.push({ call: d.call, ...(d.block ? { block: d.block } : {}), ...(d.error ? { error: d.error } : {}) });
  };
  arena.bot.on("mc_dig" as never, onDig as never);
  const t0 = Date.now();
  try {
    const out = await arena.body.runProgram(src, { timeoutMs });
    await sleep(500);
    return { out, seconds: Math.round((Date.now() - t0) / 100) / 10, air: airInRock() - 2, cobble: inventoryCount(arena.bot, "cobblestone") - before, digs };
  } finally {
    arena.bot.removeListener("mc_dig" as never, onDig as never);
  }
}

const PICKS: Array<[string, number]> = [["stone_pickaxe", 2], ["cooked_beef", 8]];
const STACK: Array<[string, number]> = [...PICKS, ["cobblestone", 128]];
const reps = Array.from({ length: REPS }, (_, i) => i + 1);

for (const rep of reps) {
  test(`collect30 ${rep}: 128 cobblestone and the ore step: z9v-s6's mc.collect("stone", 30) is refused with mc.stripMine named, nothing dug`, { skip: !want("collect30") }, async () => {
    await setUp(STACK, STEP);
    // z9v-s6's program at 22.9 min, as it was.
    const r = await program('let r;try{r=await mc.collect("stone",30,{maxDistance:24});}catch(e){if(e.code!=="not_found")throw e;r={partial:e.data};}\nreturn {r,iron:mc.findBlocks("*_iron_ore",{maxDistance:32,count:30}),pos:mc.observe().position};');
    measure("collect30", { rep, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 400), seconds: r.seconds, dug: r.air, cobble: r.cobble });
    if (LINE) return;
    assert.equal(r.out.status, "error");
    assert.equal(code(r.out), "invalid_argument");
    assert.match(message(r.out), /^mc\.collect\("stone", 30\) refused: digging plain rock round you finds no ore/);
    assert.match(message(r.out), /mc\.stripMine\(\{ want: \{ iron: 20 \} \}\)/);
    assert.equal(r.air, 0, "no block dug");
  });

  test(`collect3 ${rep}: no cobblestone, the ore step: mc.collect("stone", 3) digs 3 (the early game's stone tools)`, { skip: !want("collect3") }, async () => {
    await setUp(PICKS, STEP);
    const r = await program('return await mc.collect("stone", 3);');
    measure("collect3", { rep, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 200), seconds: r.seconds, dug: r.air, cobble: r.cobble });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(r.cobble >= 3, `cobblestone ${r.cobble}`);
  });

  test(`nostep ${rep}: 128 cobblestone, no step (no brain): mc.collect("stone", 3) digs 3`, { skip: !want("nostep") }, async () => {
    await setUp(STACK, null);
    const r = await program('return await mc.collect("stone", 3);');
    measure("nostep", { rep, status: r.out.status, code: code(r.out), seconds: r.seconds, dug: r.air, cobble: r.cobble });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(r.cobble >= 3);
  });

  test(`buildstep ${rep}: 128 cobblestone, a step about building: mc.collect("stone", 3) digs 3`, { skip: !want("buildstep") }, async () => {
    await setUp(STACK, "Build a stone wall round the base");
    const r = await program('return await mc.collect("stone", 3);');
    measure("buildstep", { rep, status: r.out.status, code: code(r.out), seconds: r.seconds, dug: r.air, cobble: r.cobble });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(r.cobble >= 3);
  });

  test(`netherrack ${rep}: 128 cobblestone, the ore step: mc.collect("netherrack", 3) of the cell's walls digs 3`, { skip: !want("netherrack") }, async () => {
    const walls: Array<[number, number, number, string]> = [
      [AT.x + 1, AT.y, AT.z, "netherrack"],
      [AT.x + 1, AT.y + 1, AT.z, "netherrack"],
      [AT.x, AT.y, AT.z - 1, "netherrack"],
      [AT.x, AT.y + 1, AT.z + 1, "netherrack"]
    ];
    await setUp(STACK, STEP, walls);
    const r = await program('return await mc.collect("netherrack", 3);');
    measure("netherrack", { rep, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 200), seconds: r.seconds, dug: r.air, netherrack: inventoryCount(arena.bot, "netherrack") });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(inventoryCount(arena.bot, "netherrack") >= 3);
  });

  test(`strip ${rep}: 128 cobblestone, the ore step: mc.stripMine({ want: { iron: 3 } }) takes the vein in the tunnel's wall`, { skip: !want("strip") }, async () => {
    // The main tunnel along z 10 from x 2 east; its north wall at the feet's row 5 ahead, the vein behind it.
    const vein: Array<[number, number, number, string]> = [
      [AT.x + 5, AT.y, AT.z - 1, "iron_ore"],
      [AT.x + 5, AT.y, AT.z - 2, "iron_ore"],
      [AT.x + 5, AT.y - 1, AT.z - 2, "iron_ore"]
    ];
    await setUp(STACK, STEP, vein);
    const r = await program('return await mc.stripMine({ want: { iron: 3 }, y: 16, maxSeconds: 150, direction: "east" });', 200_000);
    const v = r.out.status === "ok" ? (r.out.value as { stoppedBecause?: string; got?: unknown }) : undefined;
    const raw = inventoryCount(arena.bot, "raw_iron") + inventoryCount(arena.bot, "iron_ore");
    measure("strip", { rep, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 200), seconds: r.seconds, stopped: v?.stoppedBecause, raw, dug: r.air, notes: notes(r.out).length });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(raw >= 3, `raw iron ${raw}`);
    assert.equal(notes(r.out).length, 0, "the strip mine's own digs are not the model's");
  });

  test(`mineloop ${rep}: 128 cobblestone, the ore step: z9v-s6's own mc.mine tunnel loop digs all 8 cells, one note at the 6th`, { skip: !want("mineloop") }, async () => {
    await setUp(STACK, STEP);
    // As z9v-s6's turn 34 (19.0 min): along x, the feet's and the head's cell, a goTo after each pair.
    const src = `let opened=0;
for(let x=${B.x + AT.x + 1};x<=${B.x + AT.x + 4};x++){
  for(const y of [${AT.y},${AT.y + 1}]){const b=mc.blockAt({x,y,z:${B.z + AT.z}});if(b&&b.name!=="air"){await mc.mine({x,y,z:${B.z + AT.z}});opened++;}}
  await mc.goTo({x,y:${AT.y},z:${B.z + AT.z}},{range:0,timeoutMs:30000});
}
return {opened,iron:mc.findBlocks("*_iron_ore",{maxDistance:8,count:10})};`;
    const r = await program(src);
    const said = notes(r.out);
    const mined = r.digs.filter((d) => d.call === "mine" && !d.error).map((d) => d.block);
    const tunnel = [1, 2, 3, 4].flatMap((dx) => [0, 1].map((dy) => nameAt(AT.x + dx, AT.y + dy, AT.z)));
    measure("mineloop", { rep, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 200), seconds: r.seconds, opened: (r.out.value as { opened?: number } | undefined)?.opened, mined, dug: r.air, tunnel, notes: said.length, note: said[0]?.slice(0, 300) });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(tunnel.every((n) => n === "air"), `the loop's 8 cells dug: ${tunnel.join(" ")}`);
    if (LINE) return;
    assert.ok(mined.length >= 6, `mc.mine of rock ${mined.length}`);
    assert.equal(said.length, 1, said.join("\n"));
    assert.match(said[0], /^6 plain rock blocks dug with mc\.mine in this program while the step looks for ore/);
    assert.match(said[0], /mc\.stripMine\(\{ want: \{ iron: 20 \} \}\)/);
  });

  test(`doorway ${rep}: 128 cobblestone, the ore step: a doorway of 2 and an iron ore beside the bot are dug by mc.mine, no note`, { skip: !want("doorway") }, async () => {
    await setUp(STACK, STEP, [[AT.x, AT.y, AT.z - 1, "iron_ore"]]);
    const src = `const a=await mc.mine({x:${B.x + AT.x + 1},y:${AT.y},z:${B.z + AT.z}});
const b=await mc.mine({x:${B.x + AT.x + 1},y:${AT.y + 1},z:${B.z + AT.z}});
const c=await mc.mine({x:${B.x + AT.x},y:${AT.y},z:${B.z + AT.z - 1}});
return {a:a.mined.name,b:b.mined.name,c:c.mined.name,collected:c.collected};`;
    const r = await program(src);
    measure("doorway", { rep, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 200), seconds: r.seconds, value: r.out.value, notes: notes(r.out).length });
    assert.equal(r.out.status, "ok", `${code(r.out)} ${message(r.out)}`);
    assert.ok(inventoryCount(arena.bot, "raw_iron") >= 1);
    assert.equal(notes(r.out).length, 0);
  });
}
