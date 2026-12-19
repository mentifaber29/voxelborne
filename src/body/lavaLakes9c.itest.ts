// 9c: the lava lakes the eyes saw, kept for mc.castPortal (lavaLakes.ts). z7d-s3 (line 055c1fa): after a cast failed
// at a small lake at y -54, the model looked for another for 37 minutes, digging down and walking about. Here, in the
// vanilla profile (in sight only), a corridor in the rock and at its east end a cavern with a big lake (12 by 29, a
// straight edge: castPortal7u's open lake), the bot's kit the run's (one water bucket, one empty bucket):
//  A. a small lake (3 by 2: no site, too little for a room) beside the corridor at the start; the bot walks from the
//     cavern past the big lake to the start, 64 off it, and calls mc.castPortal there;
//  B. no lava at the start: the bot, with no buckets yet (the lake not wanted then), mines an iron ore in the cavern's
//     wall by the big lake (a mining program), walks to the corridor's far end, 72 off it, gets its buckets there and
//     calls mc.castPortal;
// and the owner's third word (a cast begun, or a portal standing, always found again):
//  C. a cast at the big lake cut part-way (after its frame's floor, step 4), the bot 30 off along the corridor, then
//     mc.castPortal again: the frame begun finished, not a new one;
//  D. a portal cast and lit, the bot 72 off at the corridor's far end, then mc.castPortal again: back to the portal.
// On the line (7b40eb1) the cast knows only what is in sight from where it is called. Fire resistance is worn; the
// world is peaceful while the file runs. LAKES9C=A,B runs only those; LAKES9C_REPS=n repeats each.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { mine } from "./blocks";
import { goTo } from "./nav";
import { OPEN, setPerception, VANILLA } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
let difficulty = "easy";
const only = (process.env.LAKES9C ?? "").split(",").filter(Boolean);
const which = (n: string): boolean => only.length === 0 || only.includes(n);
const REPS = Math.max(1, Number(process.env.LAKES9C_REPS ?? 1));

/** The corridor's floor and the lakes' top at S.y; the bot's feet one over it. */
const S = { x: 11600, y: 120, z: 10800 };
const BOX = { x0: S.x - 12, x1: S.x + 90, y0: S.y - 4, y1: S.y + 9, z0: S.z - 30, z1: S.z + 30 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Lakes9cBot");
  const said = await arena.cmd("difficulty");
  difficulty = /is (\w+)/.exec(said)?.[1]?.toLowerCase() ?? "easy";
  await arena.cmd("difficulty peaceful");
  await run(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y1, BOX.z1, "minecraft:air").catch(() => undefined);
  await run(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  // The memories are the run's, not the file's: each case begins with none (lavaLakes.ts is absent on the line).
  const forgetCasts = await import("./castMemory").then((m) => (m as { forgetCasts?: (bot: typeof arena.bot) => void }).forgetCasts, () => undefined);
  forgetCasts?.(arena.bot);
  const forgetLakes = await import("./lavaLakes").then((m) => (m as { forgetLavaLakes?: (bot: typeof arena.bot) => void }).forgetLavaLakes, () => undefined);
  forgetLakes?.(arena.bot);
  setPerception(arena.bot, VANILLA);
});

/** Fills in slabs of y (a fill takes 32768 blocks at most). */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 2) {
    const top = Math.min(Math.max(y0, y1), y + 1);
    let reply = "";
    for (let attempt = 0; attempt < 40; attempt++) {
      reply = await run(`fill ${x0} ${y} ${z0} ${x1} ${top} ${z1} ${block}`);
      if (!/not loaded|position is not loaded/i.test(reply)) break;
      await sleep(250);
    }
  }
}

/** The rock, the corridor, the cavern and its big lake; the small lake beside the corridor's start when `small`; an iron ore in the cavern's wall. */
async function build(small: boolean): Promise<void> {
  await run(`kill @e[type=!minecraft:player,x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0},dz=${BOX.z1 - BOX.z0}]`);
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y1, BOX.z1, "minecraft:deepslate");
  // Bedrock under all: no stair down out of the box.
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y0, BOX.z1, "minecraft:bedrock");
  await fill(S.x - 8, S.y + 1, S.z - 1, S.x + 56, S.y + 3, S.z + 1, "minecraft:air");
  await fill(S.x + 56, S.y + 1, S.z - 14, S.x + 82, S.y + 7, S.z + 18, "minecraft:air");
  await fill(S.x + 56, S.y, S.z - 14, S.x + 82, S.y, S.z + 18, "minecraft:stone");
  await fill(S.x + 66, S.y, S.z - 12, S.x + 77, S.y, S.z + 16, "minecraft:lava");
  await run(`setblock ${S.x + 70} ${S.y + 2} ${S.z - 15} minecraft:iron_ore`);
  if (small) {
    await fill(S.x + 2, S.y + 1, S.z + 2, S.x + 4, S.y + 3, S.z + 3, "minecraft:air");
    await fill(S.x + 2, S.y, S.z + 2, S.x + 4, S.y, S.z + 3, "minecraft:lava");
  }
}

/** The run's kit: one water bucket, one empty bucket, blocks, pickaxes, flint and steel, food; without the buckets when `buckets` is false. */
async function kit(buckets = true): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["cobblestone", 64], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["flint_and_steel", 1], ["cooked_beef", 16]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  if (buckets) await giveBuckets();
  await sleep(800);
}

async function giveBuckets(): Promise<void> {
  await arena.cmd("give {bot} minecraft:water_bucket 1");
  await arena.cmd("give {bot} minecraft:bucket 1");
  await sleep(600);
}

/** Obsidian in the cavern: one frame cast whole is 10 and the two turned behind its edge; two frames begun, more. */
const obsidianInCavern = (): number => arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName.obsidian.id, point: new Vec3(S.x + 70, S.y, S.z), maxDistance: 24, count: 200 }).length;

/** The cast's line in the observation (9c; absent on the line). */
async function castPlace(): Promise<string> {
  const o = await import("./perception").then((m) => m.observeAs(arena.bot));
  return (o as { castPlace?: string }).castPlace ?? "(none)";
}

async function place(feet: { x: number; y: number; z: number }, probe: Vec3, name: string): Promise<void> {
  await run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(feet.x + 0.5, feet.y, feet.z + 0.5)) < 1 && arena.bot.blockAt(probe)?.name === name, "at the start, the place loaded", 30000);
  await eventually(() => arena.bot.entity.onGround, "on the ground", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await sleep(1200);
}

/** mc.castPortal with the run's 480 s, watched: the outcome, the seconds, the way walked and the cells stood in, time in lava. */
async function cast(t: { diagnostic: (s: string) => void }, label: string): Promise<{ lit: boolean; outcome: string; seconds: number; walked: number; cells: number; inLava: number }> {
  const bot = arena.bot;
  let inLava = 0;
  let walked = 0;
  let last = bot.entity.position.clone();
  const cells = new Set<string>();
  const watch = setInterval(() => {
    const p = bot.entity.position;
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
    const step = p.distanceTo(last);
    if (step < 8) walked += step;
    last = p.clone();
    cells.add(p.floored().toString());
  }, 100);
  const started = Date.now();
  const outcome = await castPortal(arena.body.context(), { maxSeconds: 480 })
    .then(
      (r) => `lit at (${r.at.x}, ${r.at.y}, ${r.at.z}); found: ${r.found.join(" | ")}; ${r.seconds} s; fetches ${JSON.stringify(r.fetches)}`,
      (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
    )
    .finally(() => clearInterval(watch));
  const seconds = Math.round((Date.now() - started) / 1000);
  const stats = await import("./lavaLakes").then((m) => (m as { lakeWatchStats?: (b: typeof bot) => unknown }).lakeWatchStats?.(bot), () => undefined);
  const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 32, count: 20 }).length;
  t.diagnostic(`${label}: ${outcome.slice(0, 1600)}`);
  t.diagnostic(`${label}: ${seconds} s; walked ${Math.round(walked)} blocks, ${cells.size} cells stood in; in lava ${inLava} samples; ${portal} portal blocks; the watcher ${JSON.stringify(stats ?? "absent")}`);
  return { lit: outcome.startsWith("lit") && portal >= 6, outcome, seconds, walked, cells: cells.size, inLava };
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`A${REPS > 1 ? `#${rep}` : ""}. a small lake at the start, a big lake seen on the way 64 off (the vanilla profile): the cast goes to the big lake and lights the portal`, { skip: !which("A") }, async (t) => {
    await build(true);
    await kit();
    // In the cavern beyond the big lake; then the walk west past it, through the corridor to the start.
    await place({ x: S.x + 80, y: S.y + 1, z: S.z - 13 }, new Vec3(S.x + 77, S.y, S.z - 12), "lava");
    const walkStart = Date.now();
    await goTo(arena.body.context(), { x: S.x + 1, y: S.y + 1, z: S.z }, { range: 0, timeoutMs: 90000 });
    t.diagnostic(`the walk to the start: ${Math.round((Date.now() - walkStart) / 1000)} s, at ${arena.bot.entity.position}`);
    await sleep(1500);
    const r = await cast(t, "A");
    assert.equal(r.inLava, 0, "never in the lava");
    assert.ok(r.lit, r.outcome.slice(0, 600));
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`B${REPS > 1 ? `#${rep}` : ""}. a lake seen during a mining program, the cast called 72 off with no lava in sight (the vanilla profile): it goes there and lights the portal`, { skip: !which("B") }, async (t) => {
    await build(false);
    await kit(false);
    await place({ x: S.x + 70, y: S.y + 1, z: S.z - 13 }, new Vec3(S.x + 70, S.y, S.z - 12), "lava");
    await mine(arena.body.context(), { x: S.x + 70, y: S.y + 2, z: S.z - 15 });
    await sleep(1000);
    const walkStart = Date.now();
    await goTo(arena.body.context(), { x: S.x - 6, y: S.y + 1, z: S.z }, { range: 0, timeoutMs: 90000 });
    t.diagnostic(`the walk away: ${Math.round((Date.now() - walkStart) / 1000)} s, at ${arena.bot.entity.position}`);
    await giveBuckets();
    t.diagnostic(`B: the observation's line with the buckets: ${await castPlace()}`);
    await sleep(1000);
    const r = await cast(t, "B");
    assert.equal(r.inLava, 0, "never in the lava");
    assert.ok(r.lit, r.outcome.slice(0, 600));
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`C${REPS > 1 ? `#${rep}` : ""}. a cast at the big lake cut part-way (after step 4), the bot 30 off, mc.castPortal again: the frame begun finished, not a new one`, { skip: !which("C") }, async (t) => {
    await build(false);
    await kit();
    await place({ x: S.x + 60, y: S.y + 1, z: S.z }, new Vec3(S.x + 66, S.y, S.z), "lava");
    // The first call, cut once the frame's floor is cast (6 obsidian: the edge's ends, the two behind them, the floor).
    const cut = new AbortController();
    const started = Date.now();
    const watch = setInterval(() => {
      if (obsidianInCavern() >= 6) cut.abort();
    }, 200);
    const first = await castPortal(arena.body.context(cut.signal), { maxSeconds: 480 }).then(
      (r) => `lit (not cut) at (${r.at.x}, ${r.at.y}, ${r.at.z})`,
      (e: unknown) => `${(e as { code?: string }).code ?? "error"}: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`
    ).finally(() => clearInterval(watch));
    await sleep(1500);
    const before = obsidianInCavern();
    t.diagnostic(`C, the first call: ${first} after ${Math.round((Date.now() - started) / 1000)} s; obsidian ${before}; the line: ${await castPlace()}`);
    // Other work: along the corridor, 30 off.
    await goTo(arena.body.context(), { x: S.x + 30, y: S.y + 1, z: S.z }, { range: 0, timeoutMs: 60000 });
    t.diagnostic(`C, away at ${arena.bot.entity.position}; the line: ${await castPlace()}`);
    await sleep(1000);
    const r = await cast(t, "C");
    const after = obsidianInCavern();
    t.diagnostic(`C: obsidian ${before} after the cut, ${after} at the end (one frame cast whole: 12)`);
    assert.equal(r.inLava, 0, "never in the lava");
    assert.ok(r.lit, r.outcome.slice(0, 600));
    assert.match(r.outcome, /back at the portal cast begun/, "the frame begun finished");
    assert.ok(after <= 14, `one frame: ${after} obsidian`);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`D${REPS > 1 ? `#${rep}` : ""}. a portal cast and lit, the bot 72 off after other work, mc.castPortal again: back to the portal, nothing built`, { skip: !which("D") }, async (t) => {
    await build(false);
    await kit();
    await place({ x: S.x + 60, y: S.y + 1, z: S.z }, new Vec3(S.x + 66, S.y, S.z), "lava");
    const r0 = await cast(t, "D, the first cast");
    assert.ok(r0.lit, r0.outcome.slice(0, 600));
    const obsidian0 = obsidianInCavern();
    // Other work: to the corridor's far end.
    await goTo(arena.body.context(), { x: S.x - 6, y: S.y + 1, z: S.z }, { range: 0, timeoutMs: 90000 });
    t.diagnostic(`D, away at ${arena.bot.entity.position}; the line: ${await castPlace()}`);
    await sleep(1000);
    const r = await cast(t, "D");
    const portalNear = arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName.nether_portal.id, maxDistance: 6, count: 1 }).length > 0;
    t.diagnostic(`D: obsidian ${obsidian0} after the first cast, ${obsidianInCavern()} now; a portal within 6 of the bot: ${portalNear}`);
    assert.ok(r.lit, r.outcome.slice(0, 600));
    assert.match(r.outcome, /stands at .*went back to it/, "back to the portal cast");
    assert.ok(portalNear, "the bot at the portal");
    assert.ok(r.seconds < 90, `${r.seconds} s`);
  });
}
