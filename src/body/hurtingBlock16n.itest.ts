// Server drills of round 16n (docs/phases/16n.md, hurtingBlock.ts): the reflex that gets the body out of a block that hurts it
// where it is, one drill per block. Powder snow on z16e-s6's real slope, where it froze to death at (-4073.5, 107, -19303.5)
// (server 6's world after the run, read offline: the fixture 16n-z16e-s6-slope, patched into this server's world of the same
// seed, the mobs in its box killed at each lay); the other four in the arena in the sky (no death world holds them).
// The drills (HURT16N, a comma list; all by default), each in the arms of HURT16N_ARMS (line: hurtingBlockKnobs.on off; fix:
// on; both by default), HURT16N_REPS reps (default 2), the vanilla profile, the reflexes on, no armour:
//   powder: dropped in where it died, as the run had it when the model's next program began at 328 s (frozen through: the
//     reflexes off until the server's frozen ticks are 140; health 17 by /damage 3; the run's kit), then that program
//     (`await mc.wait(70000); return {...}`), then 30 s more (no program);
//   gather: the snow block where the gather's step off left it at 304 s, (-4031.5, 131, -19308.5), four rabbits (the run's
//     prey, a mob that walks on powder snow) summoned along the run's track down the slope, the looked-over areas forgotten,
//     then `mc.gatherFood({meals: 24, maxSeconds: 120})`, then 10 s more;
//   cactus: pressed against a cactus two high on sand (its west side), then `mc.wait(30000)`, then 10 s more;
//   berry: in the middle of a patch of grown sweet berry bushes (7 by 7, age 3, on grass), then a program that moves in it
//     (three goTo one east and back, as a walk or a fight stuck in a patch), then `mc.wait(10000)`, then 10 s more;
//   rose: in a wither rose on grass, then `mc.wait(30000)`, then 10 s more;
//   dripstone: dropped 4 onto the middle of a 3 by 3 field of upward pointed dripstone tips on stone, then `mc.wait(15000)`.
// Each rep: one MEASURE line: seconds in or at the block (the box in its cells; on a tip for the dripstone), sampled every
// 100 ms; the first second from which it stayed out; the hurts of the block's damage type and all health lost; deaths; the
// blocks broken; the reflexes' lines. HURT16N_LOG a directory for the samples.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { lookedOver } from "./gatherFood";
import { hurtTypesOf, hurtingBlockKnobs, hurtingCellsNow, readerOf, ticksFrozenOf, tipUnderFeet, type HurtBlock } from "./hurtingBlock";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { patchSite, readSite } from "./testing/siteFixture";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.HURT16N_REPS ?? 2);
const ONLY = (process.env.HURT16N ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.HURT16N_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const LOG_DIR = process.env.HURT16N_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Hurt16n");
  await cmd("difficulty easy");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The line (16n's knob off: no reflex for the five, the gather's old step), or the fix. */
function arm(which: "line" | "fix"): void {
  hurtingBlockKnobs.on = which === "fix";
}

type Kit = Array<[string, number]>;
/** z16e-s6's inventory when the gather ended there (its program's returned inventory), no armour. */
const RUN_KIT: Kit = [["spruce_planks", 5], ["stick", 1], ["crafting_table", 1], ["wooden_sword", 1], ["rabbit", 6], ["rabbit_foot", 2], ["wooden_pickaxe", 1], ["rabbit_hide", 2]];
/** The arena drills' kit: a stone sword and pickaxe, 8 bread (the eat reflex as in a run), no armour. */
const ARENA_KIT: Kit = [["stone_sword", 1], ["stone_pickaxe", 1], ["bread", 8], ["cobblestone", 16]];

async function kit(items: Kit): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([n, c]) => inventoryCount(bot, n) >= c), "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
}

const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;

// ---- the measure -------------------------------------------------------------------------------------------------

interface Measured {
  program: string;
  seconds: number;
  /** Seconds in or at the block (the program's and the tail's). */
  inside: number;
  /** The first second from which the body stayed out of it (null: never out, or never in). */
  outAt: number | null;
  /** Hurts of the block's damage type, and all health lost. */
  hurts: number;
  lost: number;
  deaths: number;
  broken: number;
  frozenMax: number;
  lines: string[];
  at: Vec3;
}

/** The reflexes on, the program run once, then `tailMs` more with the reflexes on; sampled every 100 ms. */
async function measure(label: string, program: string, o: { tailMs: number; timeoutMs: number; inBlock: () => boolean; hurtType: string; block: string }): Promise<Measured> {
  const bot = arena.bot;
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  let health = bot.health;
  let lost = 0;
  let deaths = 0;
  let broken = 0;
  let hurts = 0;
  const onHealth = (): void => {
    if (bot.health < health) {
      lost += health - bot.health;
      samples.push(`${stamp()} health ${health.toFixed(1)} to ${bot.health.toFixed(1)}`);
    }
    health = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === o.hurtType) hurts++;
    samples.push(`${stamp()} hurt ${type}`);
  };
  const onDeath = (): void => {
    deaths++;
    samples.push(`${stamp()} DEATH at ${f1(bot.entity.position)}`);
  };
  const onBlock = (old: { name: string; position: Vec3 } | null, now: { name: string }): void => {
    if (old?.name === o.block && now.name !== o.block) {
      broken++;
      samples.push(`${stamp()} ${o.block} gone at ${f1(old.position)}`);
    }
  };
  const onStart = (d: { name: string; why: string }): void => void samples.push(`${stamp()} reaction ${d.name}: ${String(d.why).slice(0, 160)}`);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("blockUpdate", onBlock as never);
  bot.on("reaction_start" as never, onStart as never);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let ended = false;
  let endedAt = 0;
  let inside = 0;
  let outAt: number | null = null;
  let frozenMax = 0;
  let lastLog = 0;
  let lastTick = Date.now();
  try {
    arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs: o.timeoutMs }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 600)}` : ""}`;
        ended = true;
        endedAt = Date.now();
      },
      (e: unknown) => {
        outcome = `threw: ${String(e)}`;
        ended = true;
        endedAt = Date.now();
      }
    );
    while (!(ended && Date.now() - endedAt >= o.tailMs) && Date.now() - t0 < o.timeoutMs + o.tailMs + 10000) {
      const now = Date.now();
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      const p = bot.entity.position;
      const inNow = bot.health > 0 && o.inBlock();
      if (inNow) {
        inside += dt;
        outAt = null;
      } else if (outAt === null && inside > 0) outAt = (now - t0) / 1000;
      frozenMax = Math.max(frozenMax, ticksFrozenOf(bot) ?? 0);
      if (now - lastLog >= 500) {
        lastLog = now;
        samples.push(`${stamp()} bot ${f1(p)} ${bot.entity.onGround ? "g" : "a"}${inNow ? " IN" : ""} frozen ${ticksFrozenOf(bot)} health ${bot.health.toFixed(1)} food ${bot.food} reacting ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("blockUpdate", onBlock as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 260)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, ...lines, "", ...samples].join("\n"));
  }
  return {
    program: outcome,
    seconds: Math.round(((ended ? endedAt : Date.now()) - t0) / 100) / 10,
    inside: Math.round(inside * 10) / 10,
    outAt: outAt === null ? null : Math.round(outAt * 10) / 10,
    hurts,
    lost: Math.round(lost * 10) / 10,
    deaths,
    broken,
    frozenMax,
    lines,
    at: bot.entity.position.clone()
  };
}

function say(t: TestContext, name: string, which: string, rep: number, m: Measured): void {
  t.diagnostic(
    `MEASURE ${name} ${which} rep ${rep}: program ${m.seconds} s; in or at it ${m.inside} s, out for good at ${m.outAt ?? "-"} s; its hurts ${m.hurts}, health lost ${m.lost}, deaths ${m.deaths}; broken ${m.broken}${m.frozenMax ? `; frozen ticks at most ${m.frozenMax}` : ""}; at ${f1(m.at)}; ${m.lines.join(" | ").slice(0, 600) || "no reflex"}`
  );
  t.diagnostic(`${name} ${which} rep ${rep}: program ${m.program.slice(0, 500)}`);
}

/** The box in a cell of `block` (the reflex's own reading, hurtingCellsOfBox, whatever the knob). */
const inCells = (block: HurtBlock) => (): boolean => hurtingCellsNow(arena.bot).some((c) => c.name === block);

// ---- powder snow: z16e-s6's slope ---------------------------------------------------------------------------------

const SITE = readSite("16n-z16e-s6-slope");

/** The run's slope laid where it was: the fixture patched in (the cells a rep dug put back), the bot over its box first, the mobs in it gone. */
async function laySlope(): Promise<string> {
  const bot = arena.bot;
  const K = SITE.kept;
  const mx = Math.round((K.x0 + K.x1) / 2);
  const mz = Math.round((K.z0 + K.z1) / 2);
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await ow(`tp {bot} ${mx + 0.5} 170 ${mz + 0.5}`);
  const corners = [new Vec3(K.x0, K.y0, K.z0), new Vec3(K.x1, K.y0, K.z0), new Vec3(K.x0, K.y0, K.z1), new Vec3(K.x1, K.y0, K.z1)];
  await eventually(() => Math.abs(bot.entity.position.x - (mx + 0.5)) < 2 && corners.every((c) => !!bot.blockAt(c)), "the slope's chunks in", 60000);
  await sleep(500);
  const rounds = await patchSite(ow, SITE, (p) => bot.blockAt(p), 2, 1500);
  await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}]`).catch(() => undefined);
  return `the slope laid: ${rounds.reduce((a, b) => a + b, 0)} cells set (${rounds.join(", ")})`;
}

/** The bot at `at` on its floor (the kit given before, over the box: no time in the powder snow for it), slow falling off. */
async function place(at: Vec3): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(at) < 1.2 && !!bot.entity.onGround, `the bot at ${f1(at)}`, 30000);
  await cmd("effect clear {bot} minecraft:slow_falling");
}

/** Where it froze to death (the middle of the powder snow cell (-4074, 107, -19304)). */
const DIED = new Vec3(-4073.5, 107, -19303.5);
/** The snow block the gather's step off at 304 s went to, (-4032, -19309). */
const LEG_START = new Vec3(-4031.5, 131, -19308.5);
/** The model's program after the gather (z16e-s6, turn 9). */
const WAIT_PROGRAM = "await mc.wait(70000);\nreturn {inventory:mc.inventory(),health:mc.observe().health,food:mc.observe().food,position:mc.observe().position};";
/** The gather from there (the run's call, its time cut to 120 s). */
const GATHER_PROGRAM = "const r = await mc.gatherFood({meals: 24, maxSeconds: 120}); return {stopped: r.stoppedBecause, got: r.got, meals: r.meals, position: r.position};";
/** Rabbits along the run's track down the slope (x, z): each on the top of its column in the fixture. */
const RABBITS = [[-4050, -19309], [-4064, -19308], [-4078, -19305], [-4092, -19307]];

/** The top of a column in the fixture (the cell over its highest block that is not air). */
function topOf(x: number, z: number): number {
  const K = SITE.kept;
  const names = new Map<number, string>();
  for (const [y, rz, runs] of SITE.rows) {
    if (rz !== z) continue;
    for (const [dx, len, i] of runs) if (x >= K.x0 + dx && x < K.x0 + dx + len) names.set(y, SITE.palette[i]);
  }
  let y = K.y1;
  while (y > K.y0 && names.get(y) === "minecraft:air") y--;
  return y + 1;
}

async function slopeDrill(t: TestContext, name: string, o: { at: Vec3; program: string; timeoutMs: number; tailMs: number; frozenThrough?: boolean; rabbits?: boolean }): Promise<Record<string, Measured[]>> {
  const out: Record<string, Measured[]> = {};
  for (const which of ARMS) {
    out[which] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(`${name} ${which} rep ${rep}: ${await laySlope()}`);
      // The kit and the arm before the bot is placed (16m's lesson: a reflex at the stand before the program).
      await kit(RUN_KIT);
      arm(which);
      await place(o.at);
      if (o.frozenThrough) {
        // The run's state at 328 s: frozen through (140 ticks, the damage every 2 s), health 17. The game's 140 ticks in it first:
        // after a death the client keeps the frozen ticks it last had (the server sends no default value), so 140 can be stale.
        await sleep(7500);
        await eventually(() => (ticksFrozenOf(arena.bot) ?? 0) >= 140, "frozen through", 20000);
        await cmd("damage {bot} 3 minecraft:generic");
        await eventually(() => arena.bot.health <= 17.5, "health 17", 5000);
      } else await sleep(300);
      if (o.rabbits) {
        lookedOver(arena.bot, true);
        for (const [x, z] of RABBITS) await ow(`summon minecraft:rabbit ${x + 0.5} ${topOf(x, z)} ${z + 0.5}`);
        await sleep(500);
      }
      const m = await measure(`${name}-${which}-${rep}`, o.program, { tailMs: o.tailMs, timeoutMs: o.timeoutMs, inBlock: inCells("powder_snow"), hurtType: "freeze", block: "powder_snow" });
      say(t, name, which, rep, m);
      out[which].push(m);
    }
  }
  arm("fix");
  setPerception(arena.bot, OPEN);
  return out;
}

// ---- the arena's four -------------------------------------------------------------------------------------------

const C = { x: 8200, y: 200, z: 8200 };

/** The arena rebuilt, the bot placed at `at` (arena coordinates offset from its centre), then `build` sets the blocks round it. */
async function arenaDrill(
  t: TestContext,
  name: string,
  o: { build: () => Promise<void>; at: { x: number; y: number; z: number }; program: string; timeoutMs: number; tailMs: number; inBlock: () => boolean; hurtType: string; block: string; dropFrom?: number }
): Promise<Record<string, Measured[]>> {
  const out: Record<string, Measured[]> = {};
  for (const which of ARMS) {
    out[which] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      await arena.reset();
      setPerception(arena.bot, VANILLA);
      await kit(ARENA_KIT);
      await o.build();
      await sleep(500);
      arm(which);
      const p = { x: C.x + o.at.x, y: C.y + o.at.y, z: C.z + o.at.z };
      // The drop's start beside the field, its fall begun once the reflexes are on (the fall's hurt is what they read).
      const start = o.dropFrom ? { x: C.x + 4.5, y: C.y, z: C.z + 0.5 } : p;
      await ow(`tp {bot} ${start.x} ${start.y} ${start.z} 90 0`);
      await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.6 && !!arena.bot.entity.onGround, `the bot at ${f1(start)}`, 10000);
      await cmd("effect give {bot} minecraft:instant_health 1 10 true");
      hurtTypesOf(arena.bot);
      if (o.dropFrom) void sleep(600).then(() => ow(`tp {bot} ${p.x} ${p.y + (o.dropFrom ?? 0)} ${p.z} 90 0`));
      const m = await measure(`${name}-${which}-${rep}`, o.program, { tailMs: o.tailMs, timeoutMs: o.timeoutMs, inBlock: o.inBlock, hurtType: o.hurtType, block: o.block });
      say(t, name, which, rep, m);
      out[which].push(m);
    }
  }
  arm("fix");
  setPerception(arena.bot, OPEN);
  return out;
}

const set = (dx: number, dy: number, dz: number, block: string): Promise<string> => ow(`setblock ${C.x + dx} ${C.y + dy} ${C.z + dz} ${block}`);
const WAIT = (ms: number): string => `await mc.wait(${ms}); return {health: mc.observe().health, position: mc.observe().position};`;

describe("16n: out of a block that hurts the body where it is (z16e-s6 froze to death in powder snow at 6.4 min)", () => {
  test("powder: dropped in where it died, frozen through, the model's mc.wait(70000): the line stands in it and freezes; the fix digs out at once", { skip: !want("powder") }, async (t) => {
    const out = await slopeDrill(t, "powder", { at: DIED, program: WAIT_PROGRAM, timeoutMs: 90000, tailMs: 30000, frozenThrough: true });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.ok(m.hurts <= 1, `freeze hurts ${m.hurts}: one at most (frozen through at the start)`);
      assert.ok(m.outAt !== null && m.outAt < 3, `out within 3 s: ${m.outAt}`);
      assert.ok(m.lines.some((l) => /^off_hurting_block: .*out of the powder snow/.test(l)), m.lines.join(" | "));
    }
    for (const m of out.line ?? []) assert.ok(m.deaths > 0 || m.inside > 60, `the line stood in it until it froze to death or 60 s: ${m.inside} s, deaths ${m.deaths}`);
  });

  test("gather: the gather across the slope with rabbits on it from where its step off left it: no death, the fix never long in the powder snow", { skip: !want("gather") }, async (t) => {
    const out = await slopeDrill(t, "gather", { at: LEG_START, program: GATHER_PROGRAM, timeoutMs: 240000, tailMs: 10000, rabbits: true });
    for (const m of out.fix ?? []) assert.equal(m.deaths, 0);
  });

  test("cactus: pressed against a cactus, mc.wait(30000): the line stands against it hurt twice a second; the fix steps away at the first hurt", { skip: !want("cactus") }, async (t) => {
    const out = await arenaDrill(t, "cactus", {
      build: async () => {
        await set(1, -1, 0, "minecraft:sand");
        await set(1, 0, 0, "minecraft:cactus");
        await set(1, 1, 0, "minecraft:cactus");
      },
      // The body's east side 1/16 into the cactus's cell (its collision 1/16 in from the cell's side): pressed against it.
      at: { x: 1 - 0.3 + 0.0625 - 0.001, y: 0, z: 0.5 },
      program: WAIT(30000),
      timeoutMs: 40000,
      tailMs: 10000,
      inBlock: inCells("cactus"),
      hurtType: "cactus",
      block: "cactus"
    });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.ok(m.hurts <= 2, `cactus hurts ${m.hurts}`);
      assert.ok(m.outAt !== null && m.outAt < 3, `away within 3 s: ${m.outAt}`);
    }
  });

  test("berry: moving in a patch of grown sweet berry bushes: the line is hurt at each move; the fix breaks the bushes round the body", { skip: !want("berry") }, async (t) => {
    const out = await arenaDrill(t, "berry", {
      build: async () => {
        await ow(`fill ${C.x - 3} ${C.y - 1} ${C.z - 3} ${C.x + 3} ${C.y - 1} ${C.z + 3} minecraft:grass_block`);
        await ow(`fill ${C.x - 3} ${C.y} ${C.z - 3} ${C.x + 3} ${C.y} ${C.z + 3} minecraft:sweet_berry_bush[age=3]`);
      },
      at: { x: 0.5, y: 0, z: 0.5 },
      program: `for (let i = 0; i < 3; i++) { await mc.goTo({x: ${C.x + 1}, y: ${C.y}, z: ${C.z}}, {range: 0, timeoutMs: 8000}).catch(() => null); await mc.goTo({x: ${C.x}, y: ${C.y}, z: ${C.z}}, {range: 0, timeoutMs: 8000}).catch(() => null); } ${WAIT(10000)}`,
      timeoutMs: 70000,
      tailMs: 10000,
      inBlock: inCells("sweet_berry_bush"),
      hurtType: "sweet_berry_bush",
      block: "sweet_berry_bush"
    });
    for (const m of out.fix ?? []) assert.equal(m.deaths, 0);
  });

  test("rose: in a wither rose, mc.wait(30000): the line stands in it withered; the fix breaks it at the first hurt", { skip: !want("rose") }, async (t) => {
    const out = await arenaDrill(t, "rose", {
      build: async () => {
        await set(0, -1, 0, "minecraft:grass_block");
        await set(0, 0, 0, "minecraft:wither_rose");
      },
      at: { x: 0.5, y: 0, z: 0.5 },
      program: WAIT(30000),
      timeoutMs: 40000,
      tailMs: 10000,
      inBlock: inCells("wither_rose"),
      hurtType: "wither",
      block: "wither_rose"
    });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.ok(m.outAt !== null && m.outAt < 3, `out within 3 s: ${m.outAt}`);
    }
  });

  test("dripstone: dropped 4 onto a field of upward dripstone tips, mc.wait(15000): the line stays on the tip; the fix steps off it", { skip: !want("dripstone") }, async (t) => {
    const onTip = (): boolean => !!arena.bot.entity.onGround && tipUnderFeet(readerOf(arena.bot), arena.bot.entity.position) !== null;
    const out = await arenaDrill(t, "dripstone", {
      build: async () => {
        await ow(`fill ${C.x - 1} ${C.y} ${C.z - 1} ${C.x + 1} ${C.y} ${C.z + 1} minecraft:pointed_dripstone[vertical_direction=up,thickness=tip]`);
      },
      at: { x: 0.5, y: 11 / 16, z: 0.5 },
      dropFrom: 4,
      program: WAIT(15000),
      timeoutMs: 25000,
      tailMs: 5000,
      inBlock: onTip,
      hurtType: "stalagmite",
      block: "pointed_dripstone"
    });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.ok(m.outAt !== null && m.outAt < 4, `off the tip within 4 s: ${m.outAt}`);
    }
  });
});
