// 10w on the server: a lava fall is no lake for the cast (lavaKind.ts has the owner's word and z10n-s1). The vanilla
// profile, built rock in a barrier shell, the cast's kit carried; each program as the model writes it.
//  fall:   a cave room, a lava fall through its roof 11 east of the bot, its source out of sight above (z10n-s1: "0 still
//          lava seen, 162 flowing"), its lava spread over the floor, heard: mc.castPortal({ maxSeconds: 450 }).
//          The line: the model's call tunnels towards the lava heard and on (z10n-s1: 72 blocks in 167.8 s). The fix: no
//          lake, said at once (not_found, "no lava lake for the cast in sight"), with the next step, nothing dug, no
//          failed cast counted; the observation's lava "a lava fall" or "flowing only".
//  wall:   the same room, the fall out of its east wall 11 east of the bot (a spring: one source in the rock, its face
//          under the lava it lets out, so out of sight as in the game), down the wall and over the floor: as fall.
//  lake:   a lava lake of 11 by 11 in the room's floor, the bot on its west shore: the cast as before, lit.
//  over:   that lake with a fall through the roof onto its east part: the lake counts, lit; the observation "a lava lake".
//  strip:  mc.stripMine({ want: { lava: true } }) in a tunnel whose way a lava fall crosses (a column of falling lava in a
//          shaft in the rock, its source on top, 8 over the feet): the line climbs toward it; the fix seals it (a fall, no
//          lake) and mines on. striplow: the same, the source 4 over the feet (within the line's climb).
// LAVA10W=fall,wall runs only those; LAVA10W_REPS=n repeats each; LAVA10W_LOG=file appends the MEASURE lines.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castMemory, forgetCasts } from "./castMemory";
import { forgetLavaLakes } from "./lavaLakes";
import { OPEN, VANILLA, observeAs, setPerception } from "./perception";
import { forgetStripMine, type StripMineResult } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const only = (process.env.LAVA10W ?? "").split(",").filter(Boolean);
const which = (n: string): boolean => only.length === 0 || only.includes(n);
const REPS = Math.max(1, Number(process.env.LAVA10W_REPS ?? 1));
const LOG = process.env.LAVA10W_LOG ?? "";

/** The frame: x 0..64, y 0..20, z 0..24 of deepslate in a barrier shell; the cave room x 4..24, y 2..7, z 3..17 (its floor y 1). */
const B = { x: 15600, y: 40, z: 15600 };
const SIZE = { x: 64, y: 20, z: 24 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("LavaFallBot");
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 2} ${B.z - 2} ${B.x + SIZE.x + 2} ${B.z + SIZE.z + 2}`);
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await fill(-1, -1, -1, SIZE.x + 1, SIZE.y + 1, SIZE.z + 1, "minecraft:air").catch(() => undefined);
    await run(`forceload remove ${B.x - 2} ${B.z - 2} ${B.x + SIZE.x + 2} ${B.z + SIZE.z + 2}`).catch(() => undefined);
    await arena.close();
  }
});

beforeEach(async () => {
  await arena.reset();
  forgetCasts(arena.bot);
  forgetLavaLakes(arena.bot);
  forgetStripMine(arena.bot);
  setPerception(arena.bot, VANILLA);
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
const cell = (x: number, y: number, z: number): Vec3 => new Vec3(B.x + x, B.y + y, B.z + z);
const nameAt = (x: number, y: number, z: number): string | undefined => arena.bot.blockAt(cell(x, y, z))?.name;

/** The frame all deepslate in a barrier shell, the entities in it gone. */
async function rock(): Promise<void> {
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y - 2},z=${B.z - 2},dx=${SIZE.x + 4},dy=${SIZE.y + 4},dz=${SIZE.z + 4}]`);
  await fill(-1, -1, -1, SIZE.x + 1, SIZE.y + 1, SIZE.z + 1, "minecraft:barrier");
  await fill(0, 0, 0, SIZE.x, SIZE.y, SIZE.z, "minecraft:deepslate");
}

/** The cave room: air x 4..24, y 2..7, z 3..17 (the floor y 1, the roof y 8). */
const room = (): Promise<void> => fill(4, 2, 3, 24, 7, 17, "minecraft:air");
/** A lake of 11 by 11 still lava in the room's floor, x 10..20, z 5..15, one deep. */
const lake = (): Promise<void> => fill(10, 1, 5, 20, 1, 15, "minecraft:lava");
/** A fall through the roof at (x, z): its source at y 10 over a shaft (y 8, 9) into the room. */
async function roofFall(x: number, z: number): Promise<void> {
  await set(x, 8, z, "air");
  await set(x, 9, z, "air");
  await set(x, 10, z, "lava");
}

/** The cast's kit (one water bucket, one empty bucket), blocks, pickaxes, flint and steel, food; fire resistance as a measure only. */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["cobblestone", 64], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["flint_and_steel", 1], ["cooked_beef", 16], ["water_bucket", 1], ["bucket", 1], ["stick", 4], ["crafting_table", 1]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await arena.cmd("effect give {bot} minecraft:night_vision 900 0 true");
  await sleep(800);
}

/** The bot to (x, y, z) in B's frame facing east, the place loaded at the client. */
async function place(x: number, y: number, z: number, probe: [number, number, number], name: string): Promise<void> {
  await run(`tp {bot} ${B.x + x + 0.5} ${B.y + y} ${B.z + z + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(cell(x, y, z).offset(0.5, 0, 0.5)) < 1 && nameAt(...probe) === name, `at the start, ${name} at the probe`, 40000);
  await eventually(() => arena.bot.entity.onGround, "on the ground", 10000);
  await sleep(1200);
}

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const message = (r: Result): string => (r.error as { message?: string } | undefined)?.message ?? "";
const code = (r: Result): string => (r.error as { code?: string } | undefined)?.code ?? "";

/** The observation's lava entry (the model's "Blocks in sight" line): count and note. */
function lavaSeen(): string {
  const o = observeAs(arena.bot) as unknown as { blocks: Array<{ name: string; count: number; note?: string }> };
  const l = o.blocks.find((b) => b.name === "lava");
  return l ? `lava ${l.count}${l.note ? ` (${l.note})` : " (no note)"}` : "no lava in sight";
}

/** The model's program: mc.castPortal({ maxSeconds: 450 }); the blocks dug, the seconds, the lava ticks, the fails counted. */
async function cast(): Promise<{ out: Result; seconds: number; digs: number; inLava: number; fails: number; portal: number }> {
  const bot = arena.bot;
  let digs = 0;
  let inLava = 0;
  const onDig = (): void => void digs++;
  bot.on("diggingCompleted" as never, onDig as never);
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
  }, 50);
  const fails0 = castMemory(bot).fails;
  const t0 = Date.now();
  try {
    const out = await arena.body.runProgram("const r = await mc.castPortal({ maxSeconds: 450 });\nreturn r;", { timeoutMs: 600_000 });
    const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 40, count: 20 }).length;
    return { out, seconds: Math.round((Date.now() - t0) / 100) / 10, digs, inLava, fails: castMemory(bot).fails - fails0, portal };
  } finally {
    clearInterval(watch);
    bot.removeListener("diggingCompleted" as never, onDig as never);
  }
}

/** A fall case: the room, the fall (`source` builds it, `probe` its first lava in the room), the bot at x `fromX` (z 10); the model's cast. */
async function fallCase(label: string, rep: number, source: () => Promise<void>, probe: [number, number, number], fromX: number): Promise<void> {
  await rock();
  await room();
  await source();
  await kit();
  await place(fromX, 2, 10, probe, "lava");
  // The fall settled: its lava over the floor under it.
  await eventually(() => nameAt(probe[0], 2, probe[2]) === "lava", "the fall down to the floor", 60000);
  await sleep(8000);
  const seen = lavaSeen();
  const r = await cast();
  const fields = { rep, seen, status: r.out.status, code: code(r.out), error: message(r.out).slice(0, 700), seconds: r.seconds, digs: r.digs, inLava: r.inLava, failsCounted: r.fails, portal: r.portal, end: arena.bot.entity.position.floored().minus(new Vec3(B.x, B.y, B.z)).toString() };
  measure(label, fields);
  assert.equal(r.out.status, "error", `no cast at a fall: ${JSON.stringify(fields)}`);
  assert.equal(code(r.out), "not_found");
  assert.match(message(r.out), /^no lava lake for the cast in sight: only flowing lava \(\d+ blocks in sight/, JSON.stringify(fields));
  assert.match(message(r.out), /Next: mc\.stripMine\(\{ want: \{ lava: true \} \}\)/);
  assert.ok(r.seconds < 20, `said at once: ${r.seconds} s`);
  assert.equal(r.digs, 0, "nothing dug");
  assert.equal(r.fails, 0, "no failed cast counted");
  assert.match(seen, /^lava \d+ \((a lava fall: flowing from a single source in the rock|flowing only: a lava fall or stream), no lake for the cast\)$/);
}

/** A lake case: the room, the lake (and `more`, settled when `landed` is lava), the bot on its west shore; the model's cast, lit. */
async function lakeCase(label: string, rep: number, more: () => Promise<void>, landed?: [number, number, number]): Promise<void> {
  await rock();
  await room();
  await lake();
  await more();
  await kit();
  await place(6, 2, 10, [10, 1, 10], "lava");
  if (landed) await eventually(() => nameAt(...landed) === "lava", "the fall down onto the lake", 60000);
  await sleep(8000);
  const seen = lavaSeen();
  const r = await cast();
  const value = r.out.status === "ok" ? (r.out.value as { lit?: boolean; found?: string[]; seconds?: number }) : undefined;
  const fields = { rep, seen, status: r.out.status, lit: value?.lit, found: value?.found?.join(" | ").slice(0, 400), error: message(r.out).slice(0, 700), seconds: r.seconds, digs: r.digs, inLava: r.inLava, portal: r.portal };
  measure(label, fields);
  assert.equal(value?.lit, true, JSON.stringify(fields));
  assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
  assert.match(seen, /^lava \d+ \(a lava lake: \d+ still at its top\)$/);
}

/** The strip case: a tunnel's way east at y 2 (z 21) crossed at x 40 by a column of falling lava (its source at y `top`). */
async function stripCase(label: string, rep: number, top: number): Promise<void> {
  await rock();
  await fill(40, 2, 21, 40, top - 1, 21, "minecraft:air");
  await set(40, top, 21, "lava");
  await kit();
  await set(34, 2, 21, "air");
  await set(34, 3, 21, "air");
  await place(34, 2, 21, [40, 3, 21], "lava");
  await eventually(() => nameAt(40, 2, 21) === "lava", "the fall down the shaft", 60000);
  await sleep(3000);
  const bot = arena.bot;
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (l: unknown): void => void trail.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(l).slice(0, 200)}`);
  bot.on("strip_mine" as never, onTrail as never);
  let out: Result;
  try {
    out = await arena.body.runProgram(`return await mc.stripMine({ want: { lava: true }, y: ${B.y + 2}, maxSeconds: 60, direction: "east", fresh: true });`, { timeoutMs: 150_000 });
  } finally {
    bot.removeListener("strip_mine" as never, onTrail as never);
  }
  const v = out.status === "ok" ? (out.value as StripMineResult) : undefined;
  const fields = { rep, status: out.status, error: message(out).slice(0, 300), stopped: v?.stoppedBecause, lava: v?.lava, next: v?.next?.slice(0, 160), sealed: v?.sealed, tunnel: v?.tunnel, met: v?.met, seconds: v?.seconds, trail: trail.slice(-8) };
  measure(label, fields);
  assert.equal(out.status, "ok", JSON.stringify(fields));
  assert.equal(v?.lava, undefined, `no lava for the cast at a fall: ${JSON.stringify(fields)}`);
  assert.doesNotMatch(v?.stoppedBecause ?? "", /^found/);
  assert.ok((v?.sealed?.lava ?? 0) >= 1, "the fall sealed off");
  assert.ok(trail.some((m) => /flowing: a lava fall or stream, no lake/.test(m)), `the trail: ${trail.join(" | ")}`);
}

for (let rep = 1; rep <= REPS; rep++) {
  const r = REPS > 1 ? `#${rep}` : "";
  test(`fall${r}: a lava fall through the roof, its source out of sight (z10n-s1): no lake, said at once`, { skip: !which("fall"), timeout: 700_000 }, () => fallCase("fall", rep, () => roofFall(16, 10), [16, 7, 10], 5));
  test(`wall${r}: a lava fall out of the cave's wall: no lake, said at once`, { skip: !which("wall"), timeout: 700_000 }, () => fallCase("wall", rep, () => set(25, 6, 10, "lava"), [24, 6, 10], 13));
  test(`lake${r}: a lava lake of 11 by 11 in the cave's floor: cast and lit as before`, { skip: !which("lake"), timeout: 700_000 }, () => lakeCase("lake", rep, async () => undefined));
  test(`over${r}: a lava fall onto a lake: the lake counts, cast and lit`, { skip: !which("over"), timeout: 700_000 }, () => lakeCase("over", rep, () => roofFall(18, 10), [18, 2, 10]));
  test(`strip${r}: mc.stripMine({ want: { lava: true } }) meets a lava fall: sealed, no lava for the cast`, { skip: !which("strip"), timeout: 300_000 }, () => stripCase("strip", rep, 10));
  test(`striplow${r}: the same, the fall's source 4 over the feet: sealed, no lava for the cast`, { skip: !which("striplow"), timeout: 300_000 }, () => stripCase("striplow", rep, 6));
}
