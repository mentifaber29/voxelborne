// shaft1 (the beach village, 2026-12-08; docs/phases/shaft1.md): mc.goTo out of a flooded pit, on a server. Two builders
// got into one pit under a beach: the stair one's walk had dug down from a water hole, the water run in. Leo drowned at
// its floor after 6.5 minutes; Dieter, shut into it under the two dirt of his own foundation, had six goTo end "no path
// ...; and swimming: cannot swim there: no way through the water to there" and got out by his model's own trials.
// The pits here are laid in the sky by command, each in a block of its own, the bot set down at the floor with a
// builder's kit (a stone pickaxe, dirt), the reflexes on, one mc.goTo to a spot on the land beside the pit:
//   - stone: a shaft one across in stone, water 5 deep, three of air over it up to the rim;
//   - sand: the same in a beach's sand (a step dug under sand that comes down);
//   - lid: Dieter's: water 4 deep with an arm along the floor, two dirt over its top cell, air over them.
// Each with the knobs off (swim.ts pitKnobs: the line of before) and on. The line "MEASURE <pit> <off|on>: ..." is the
// A/B's row. FLOODEDPIT (a comma list of pits, all by default), FLOODEDPIT_REPS (default 1).
//   - idle (only by FLOODEDPIT=idle): the lid pit with no program and no door, the reflexes alone, 75 s: a record of
//     what the air reflex does there (it digs a nook into the wall and closes it: air), nothing asserted.
//   npm run test:file -- src/body/floodedPit.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { eyesInWater } from "./breathing";
import { inventoryCount } from "./items";
import { boxInWater, pitKnobs } from "./swim";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.FLOODEDPIT_REPS ?? 1);
const ONLY = (process.env.FLOODEDPIT ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

/** The block the pits are laid in: its top at y (the land's stand at y + 1), the pit's column at (x, z). */
const SITE = { x: 8600, y: 160, z: 8600 };
const HALF = 9;
const DEEP = 10;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("PitBot");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await ow(`forceload add ${SITE.x - HALF - 2} ${SITE.z - HALF - 2} ${SITE.x + HALF + 2} ${SITE.z + HALF + 2}`);
});

after(async () => {
  pitKnobs.top = pitKnobs.falling = pitKnobs.lid = true;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await ow(`fill ${SITE.x - HALF - 1} ${SITE.y - DEEP} ${SITE.z - HALF - 1} ${SITE.x + HALF + 1} ${SITE.y + 8} ${SITE.z + HALF + 1} minecraft:air`).catch(() => undefined);
  await ow(`forceload remove ${SITE.x - HALF - 2} ${SITE.z - HALF - 2} ${SITE.x + HALF + 2} ${SITE.z + HALF + 2}`).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Pit = "stone" | "sand" | "lid";

/** The pit laid anew; the bot over it. Where the bot is set down (the pit's floor) comes back. */
async function lay(pit: Pit): Promise<{ x: number; y: number; z: number }> {
  const bot = arena.bot;
  const { x, y, z } = SITE;
  await cmd("effect give {bot} minecraft:slow_falling 20 0 true");
  await ow(`tp {bot} ${x + 6.5} ${y + 3} ${z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - x - 6.5, bot.entity.position.z - z - 0.5) < 1, "the bot over the site", 20000);
  await ow(`kill @e[type=item,x=${x},y=${y},z=${z},distance=..30]`).catch(() => undefined);
  await ow(`fill ${x - HALF} ${y - DEEP} ${z - HALF} ${x + HALF} ${y} ${z + HALF} minecraft:stone`);
  await ow(`fill ${x - HALF} ${y + 1} ${z - HALF} ${x + HALF} ${y + 8} ${z + HALF} minecraft:air`);
  // Barriers round the land so nothing walks off into the sky.
  for (const [ax, az, bx, bz] of [[-HALF - 1, -HALF - 1, HALF + 1, -HALF - 1], [-HALF - 1, HALF + 1, HALF + 1, HALF + 1], [-HALF - 1, -HALF - 1, -HALF - 1, HALF + 1], [HALF + 1, -HALF - 1, HALF + 1, HALF + 1]]) {
    await ow(`fill ${x + ax} ${y + 1} ${z + az} ${x + bx} ${y + 8} ${z + bz} minecraft:barrier`);
  }
  // A beach: sand four deep on the stone round the pit.
  if (pit === "sand") await ow(`fill ${x - 4} ${y - 3} ${z - 4} ${x + 4} ${y} ${z + 4} minecraft:sand`);
  if (pit === "lid") {
    // Water 4 deep (y - 7 to y - 4), an arm west along the floor; two dirt over the top cell, air over them (y - 1 and y).
    await ow(`fill ${x} ${y - 7} ${z} ${x} ${y - 4} ${z} minecraft:water`);
    await ow(`fill ${x - 1} ${y - 7} ${z} ${x - 1} ${y - 5} ${z} minecraft:water`);
    await ow(`fill ${x} ${y - 3} ${z} ${x} ${y - 2} ${z} minecraft:dirt`);
    await ow(`fill ${x} ${y - 1} ${z} ${x} ${y} ${z} minecraft:air`);
  } else {
    // Water 5 deep (y - 7 to y - 3), three of air over it (y - 2 to y): the bank three over the water's top.
    await ow(`fill ${x} ${y - 7} ${z} ${x} ${y - 3} ${z} minecraft:water`);
    await ow(`fill ${x} ${y - 2} ${z} ${x} ${y} ${z} minecraft:air`);
  }
  await cmd("time set 4600");
  await eventually(() => bot.blockAt(new Vec3(x, y - 7, z))?.name === "water" && bot.blockAt(new Vec3(x + 3, y, z))?.name === (pit === "sand" ? "sand" : "stone"), "the pit laid", 20000);
  return pit === "lid" ? { x: x - 0.5, y: y - 6.9, z: z + 0.5 } : { x: x + 0.5, y: y - 6.9, z: z + 0.5 };
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // A builder's: a pickaxe, earth for helpers. No door, no shovel.
  for (const [item, n] of [["stone_pickaxe", 1], ["dirt", 16], ["bread", 4]] as Array<[string, number]>) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "dirt") >= 16 && inventoryCount(bot, "stone_pickaxe") >= 1, "the kit", 8000);
}

interface Outcome {
  status: string;
  seconds: number;
  alive: boolean;
  lowestAir: number;
  lowestHealth: number;
  at: Vec3;
  onLand: boolean;
  note: string;
}

/** The bot at the pit's floor, one mc.goTo to the land six east of the pit, `ms` at most. */
async function drill(pit: Pit, on: boolean, ms: number): Promise<Outcome> {
  const bot = arena.bot;
  pitKnobs.top = pitKnobs.falling = pitKnobs.lid = on;
  await fresh();
  const start = await lay(pit);
  await cmd("effect clear {bot}");
  await ow(`tp {bot} ${start.x} ${start.y} ${start.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1.5 && boxInWater((p) => bot.blockAt(p), bot.entity.position), "the bot in the pit's water", 15000);
  let died = false;
  let lowestAir = bot.oxygenLevel ?? 20;
  let lowestHealth = bot.health;
  const onDeath = (): void => {
    died = true;
  };
  const sample = setInterval(() => {
    lowestAir = Math.min(lowestAir, bot.oxygenLevel ?? 20);
    if (bot.health > 0) lowestHealth = Math.min(lowestHealth, bot.health);
  }, 100);
  bot.once("death", onDeath);
  const target = { x: SITE.x + 6, y: SITE.y + 1, z: SITE.z };
  const t0 = Date.now();
  let status = "running";
  let note = "";
  try {
    arena.body.reflexes.start();
    const result = await arena.body.runProgram(`const r = await mc.goTo({x:${target.x},y:${target.y},z:${target.z}},{range:1,timeoutMs:${ms - 5000}}); return r;`, { timeoutMs: ms });
    status = result.status;
    const value = (result as { value?: { outOfWater?: string } }).value;
    note = result.error ? JSON.stringify(result.error).slice(0, 500) : (value?.outOfWater ?? "");
  } finally {
    clearInterval(sample);
    bot.off("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const at = bot.entity.position.clone();
  const onLand = !died && bot.health > 0 && !eyesInWater(bot) && Math.hypot(at.x - target.x - 0.5, at.z - target.z - 0.5) <= 2.5 && Math.abs(at.y - target.y) < 1.2;
  return { status, seconds: Math.round((Date.now() - t0) / 100) / 10, alive: !died && bot.health > 0, lowestAir, lowestHealth: Math.round(lowestHealth * 10) / 10, at, onLand, note };
}

const line = (pit: Pit, on: boolean, o: Outcome): string =>
  `MEASURE ${pit} ${on ? "on" : "off"}: ${o.status} in ${o.seconds} s, ${o.alive ? "alive" : "DEAD"}, ${o.onLand ? "on the land" : "NOT on the land"} at (${o.at.x.toFixed(1)}, ${o.at.y.toFixed(1)}, ${o.at.z.toFixed(1)}), lowest air ${o.lowestAir}/20, lowest health ${o.lowestHealth}; ${o.note}`;

async function ab(t: TestContext, pit: Pit): Promise<void> {
  for (let rep = 0; rep < REPS; rep++) {
    // Before: 45 s is the six goTo of the run in one (each ended within 20 s).
    const off = await drill(pit, false, 45_000);
    t.diagnostic(line(pit, false, off));
    console.log(line(pit, false, off));
    const on = await drill(pit, true, 120_000);
    t.diagnostic(line(pit, true, on));
    console.log(line(pit, true, on));
    assert.equal(on.alive, true, line(pit, true, on));
    assert.equal(on.status, "ok", line(pit, true, on));
    assert.equal(on.onLand, true, line(pit, true, on));
  }
}

/** The bot under the lid with no program, the reflexes only, `ms` long: what the air reflex does there. */
async function idle(ms: number): Promise<string> {
  const bot = arena.bot;
  await fresh();
  const start = await lay("lid");
  await cmd("effect clear {bot}");
  await ow(`tp {bot} ${start.x} ${start.y} ${start.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1.5 && boxInWater((p) => bot.blockAt(p), bot.entity.position), "the bot in the pit's water", 15000);
  let died = false;
  let lowestAir = 20;
  let lowestHealth = bot.health;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < ms && !died) {
      lowestAir = Math.min(lowestAir, bot.oxygenLevel ?? 20);
      if (bot.health > 0) lowestHealth = Math.min(lowestHealth, bot.health);
      await sleep(100);
    }
  } finally {
    bot.off("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  const at = bot.entity.position;
  return `${died ? "DEAD" : "alive"} after ${Math.round((Date.now() - t0) / 1000)} s at (${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)}), eyes ${eyesInWater(bot) ? "in water" : "out"}, lowest air ${lowestAir}/20, lowest health ${Math.round(lowestHealth * 10) / 10}; reflexes: ${lines.join(" | ") || "none"}`;
}

describe("shaft1: mc.goTo out of a flooded pit", () => {
  test("idle under the lid (no program, no door): what the air reflex does there; a record, nothing asserted but the line", { skip: !ONLY.includes("idle") }, async (t) => {
    const out = await idle(75_000);
    t.diagnostic(`MEASURE idle: ${out}`);
    console.log(`MEASURE idle: ${out}`);
    assert.ok(out.length > 0);
  });
  test("stone: a shaft one across, water 5 deep, the rim three over it: up to the water's top, a step dug into the wall, out", { skip: !want("stone") }, async (t) => {
    await ab(t, "stone");
  });
  test("sand: the same in a beach's sand: the step dug as the sand over it comes down", { skip: !want("sand") }, async (t) => {
    await ab(t, "sand");
  });
  test("lid: water shut under two dirt with air over them (Dieter's): the dirt dug from below, then out", { skip: !want("lid") }, async (t) => {
    await ab(t, "lid");
  });
});
