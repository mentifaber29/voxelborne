// Server drills of round lavaedge1 (docs/phases/lavaedge1.md): tobycm1 run 40 (the Nether, 130.3 min) stood still with its
// box 0.0004 inside a lavafall's cell by a corner (the column at (-30, 51..54, 57), the body at x -28.961, z 58.2996 in the
// cell (-29, 52, 58) on nether wart blocks), where the lava guard's let-go had brought it to rest; the server burned it 20 to
// 0 in 4.4 s and nothing answered. The drills lay the place in a box of barriers in the Nether: the column of falling lava
// at (X-1, Y..Y+4, Z-1), fed by a source held at its top, down a shaft through the floor; the body's cell (X, Y, Z); the
// run's kit (iron, a golden helmet, a shield, 8 ender pearls, blocks, food); the reflexes on, the vanilla profile, no mobs.
// Resistance III for all arms alike, so that the line lives through its rep (the hurts are counted, not the death).
//   stand: the body put where run 40 stood (x X+0.039, z Z+0.2996), the program mc.wait(6000);
//   walk:  the body put 1.5 north of there facing the column, forward held as a program's key (the guard under it) for 4 s,
//          the start moved so that the line's rest is run 40's (a first walk's rest, the start moved by what is missing).
//   walled: the owner's limit (2026-12-13): a body that burns keeps its reactions; the body walled in (its eight cells round at
//          the feet and the head netherrack, a roof) and burning: "fire" a fire set in its cell; "afterLava" a lava source in
//          its cell for 150 ms before the reflexes start (one hurt typed lava, alight 15 s, no lava left); "beside" in run 40's
//          cell with the lavafall as the ring's eighth cell (its corner 0.2 off the box), a fire set in its cell. No escape_lava
//          in either arm, the reactions alike.
// LAVAEDGE1 names the drills (a comma list; all by default), LAVAEDGE1_ARMS the arms (line: lavaEdgeKnobs server and hurt
// off; watch: hurt on alone; fix: both on; all by default), LAVAEDGE1_REPS the reps (default 2), LAVAEDGE1_LOG a directory
// for the samples. Each rep: one MEASURE line: seconds in lava by the server's rule (sampled every 50 ms), the lava hurts and
// the fire hurts the server dealt, all health lost, deaths, the pearls thrown, the reactions, the rest.
// lavaedge1b (docs/phases/lavaedge1b.md, the owner's word: a step aside, not a pearl at once): the fix's stand steps aside to
// its cell's middle and throws no pearl; LAVA_ASIDE=off (lavaAsideKnobs.step) is the pearl first, as lavaedge1 measured it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow, lavaAsideKnobs } from "./lavaEscape";
import { lavaEdgeKnobs } from "./lavaFlow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.LAVAEDGE1_REPS ?? 2);
const ONLY = (process.env.LAVAEDGE1 ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
type ArmName = "line" | "watch" | "fix";
const ARMS = (process.env.LAVAEDGE1_ARMS ?? "line,watch,fix").split(",").filter(Boolean) as ArmName[];
const LOG_DIR = process.env.LAVAEDGE1_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** The body's cell; its floor one under. */
const X = 1600;
const Y = 70;
const Z = 1600;
const HALF = 6;
const HIGH = 8;
/** Run 40's stand in its cell. */
const STAND = { x: X + 0.039, z: Z + 0.2996 };

before(async () => {
  arena = await openArena("LavaEdge1");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  await nether(`forceload add ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`);
  await fillIn(X - HALF - 1, Y - 9, Z - HALF - 1, X + HALF + 1, Y + HIGH, Z + HALF + 1, "minecraft:barrier");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`fill ${X - HALF} ${Y - 8} ${Z - HALF} ${X + HALF} ${Y + HIGH - 1} ${Z + HALF} minecraft:air`).catch(() => undefined);
  await nether(`forceload remove ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`).catch(() => undefined);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

function arm(which: ArmName): void {
  lavaEdgeKnobs.server = which === "fix";
  lavaEdgeKnobs.hurt = which !== "line";
}

async function fillIn(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await nether(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/**
 * The place laid again: netherrack under a floor of nether wart blocks, air over it; the column's shaft through the floor down
 * to Y-6, the source at Y+4 walled in by barriers on its four sides, falling lava under it to the shaft's foot. A body still
 * burning is put out first (water in a corner, the bot in it).
 */
async function layPlace(): Promise<void> {
  if (arena.bot.entity && onFire(arena.bot.entity)) {
    await fillIn(X - HALF, Y, Z - HALF, X + HALF, Y + HIGH - 1, Z + HALF, "minecraft:air");
    await fillIn(X - HALF, Y - 1, Z - HALF, X + HALF, Y - 1, Z + HALF, "minecraft:nether_wart_block");
    await nether(`setblock ${X + 4} ${Y} ${Z + 4} minecraft:water`);
    await nether(`tp {bot} ${X + 4.5} ${Y} ${Z + 4.5}`);
    await eventually(() => !onFire(arena.bot.entity), "the fire put out", 10000);
  }
  await fillIn(X - HALF, Y - 8, Z - HALF, X + HALF, Y - 2, Z + HALF, "minecraft:netherrack");
  await fillIn(X - HALF, Y - 1, Z - HALF, X + HALF, Y - 1, Z + HALF, "minecraft:nether_wart_block");
  await fillIn(X - HALF, Y, Z - HALF, X + HALF, Y + HIGH - 1, Z + HALF, "minecraft:air");
  const cx = X - 1;
  const cz = Z - 1;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await nether(`setblock ${cx + dx} ${Y + 4} ${cz + dz} minecraft:barrier`);
  await nether(`setblock ${cx} ${Y + 5} ${cz} minecraft:barrier`);
  await fillIn(cx, Y - 6, cz, cx, Y + 3, cz, "minecraft:lava[level=8]");
  await nether(`setblock ${cx} ${Y + 4} ${cz} minecraft:lava`);
  await nether(`kill @e[type=!minecraft:player,x=${X - HALF},y=${Y - 8},z=${Z - HALF},dx=${2 * HALF},dy=${HIGH + 8},dz=${2 * HALF}]`);
  // Settled (no lava that is fresh for flow1's watch).
  await sleep(4000);
}

/** Run 40's kit at its death: iron, a golden helmet, a shield; 8 ender pearls, blocks, cooked meat. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await cmd("item replace entity {bot} hotbar.0 with minecraft:iron_sword");
  await cmd("give {bot} minecraft:ender_pearl 8");
  await cmd("give {bot} minecraft:cobblestone 32");
  await cmd("give {bot} minecraft:cooked_porkchop 16");
  await eventually(() => inventoryCount(bot, "cooked_porkchop") >= 16 && inventoryCount(bot, "ender_pearl") >= 8, "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  // The escape's memory of the rep before (out of the same lava within 30 s: 6z covers its edge with blocks, and the lavafall
  // then runs over the floor): every rep a first escape, as run 40's was.
  forgetLavaEscapes(bot);
  await sleep(300);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
}

/** Whether the server's rule finds the body in lava now (whatever the arm). */
function serverInLava(): boolean {
  const was = lavaEdgeKnobs.server;
  lavaEdgeKnobs.server = true;
  try {
    return arena.bot.health > 0 && inLavaNow(arena.bot);
  } finally {
    lavaEdgeKnobs.server = was;
  }
}

const f4 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(4)}, ${p.y.toFixed(2)}, ${p.z.toFixed(4)})`;

interface Measured {
  inLava: number;
  lavaHurts: number;
  fireHurts: number;
  lost: number;
  deaths: number;
  /** lavaedge1b: ender pearls thrown in the rep. */
  pearls: number;
  reactions: string[];
  lines: string[];
  rest: Vec3;
  program: string;
}

/** The body at `start` facing north, the reflexes on, `body()` run (the drill's part), then `tailMs`; sampled every 50 ms. */
async function measure(label: string, start: { x: number; z: number }, act: () => Promise<string>, tailMs: number, pre?: () => Promise<void>): Promise<Measured> {
  const bot = arena.bot;
  // Resistance first: from the tp on the reflexes are wanted at once (the stand's first hurt comes with the tp).
  await cmd("effect give {bot} minecraft:resistance 60 2 true");
  await nether(`tp {bot} ${start.x} ${Y} ${start.z} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.x - start.x) < 1e-6 && Math.abs(bot.entity.position.z - start.z) < 1e-6, "the bot at its start", 10000);
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  let health = bot.health;
  let lost = 0;
  let deaths = 0;
  const pearls0 = inventoryCount(bot, "ender_pearl");
  let lavaHurts = 0;
  let fireHurts = 0;
  const reactions: string[] = [];
  const onHealth = (): void => {
    if (bot.health < health) lost += health - bot.health;
    health = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "lava") lavaHurts++;
    if (type === "in_fire" || type === "on_fire") fireHurts++;
    samples.push(`${stamp()} hurt ${type} at ${f4(bot.entity.position)} health ${bot.health.toFixed(1)}`);
  };
  const onDeath = (): void => {
    deaths++;
    samples.push(`${stamp()} DEATH`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions.push(`${d.name}: ${String(d.why).slice(0, 120)}`);
    samples.push(`${stamp()} reaction ${d.name}: ${String(d.why).slice(0, 160)}`);
  };
  const onGuard = (w: string): void => void samples.push(`${stamp()} lava_guard ${w}`);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("lava_guard" as never, onGuard as never);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  let inLava = 0;
  let program = "";
  let done = false;
  try {
    if (pre) await pre();
    arena.body.reflexes.start();
    const acting = act().then(
      (r) => void (program = r),
      (e: unknown) => void (program = `threw: ${String(e)}`)
    ).finally(() => void (done = true));
    let doneAt = 0;
    let last = Date.now();
    let lastLog = 0;
    while (Date.now() - t0 < 30000) {
      const now = Date.now();
      if (done && !doneAt) doneAt = now;
      if (doneAt && now - doneAt >= tailMs) break;
      const inNow = serverInLava();
      if (inNow) inLava += (now - last) / 1000;
      last = now;
      if (now - lastLog >= 250) {
        lastLog = now;
        samples.push(`${stamp()} bot ${f4(bot.entity.position)} ${bot.entity.onGround ? "g" : "a"}${inNow ? " LAVA" : ""} health ${bot.health.toFixed(1)} reacting ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(50);
    }
    await Promise.race([acting, sleep(8000)]);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("lava_guard" as never, onGuard as never);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 220)}`] : []));
  const rest = bot.entity.position.clone();
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${program}`, ...lines, "", ...samples].join("\n"));
  }
  return { inLava: Math.round(inLava * 100) / 100, lavaHurts, fireHurts, lost: Math.round(lost * 10) / 10, deaths, pearls: pearls0 - inventoryCount(bot, "ender_pearl"), reactions, lines, rest, program };
}

function say(t: TestContext, name: string, which: string, rep: number, m: Measured): void {
  const line = `MEASURE lavaedge1 ${name} ${which} rep ${rep}: in lava ${m.inLava} s, lava hurts ${m.lavaHurts}, fire hurts ${m.fireHurts}, lost ${m.lost}, deaths ${m.deaths}, pearls ${m.pearls}, rest ${f4(m.rest)} (box ${(Z - (m.rest.z - 0.3)).toFixed(5)} into the column's row); program ${m.program.slice(0, 120)}; reactions ${m.reactions.join(" | ").slice(0, 400)}; ${m.lines.join(" | ").slice(0, 600)}`;
  t.diagnostic(line);
  console.log(line);
}

/** One rep's setup: the arm's knobs off for the setup, the place, the kit, the vanilla profile, then the arm. */
async function ready(which: ArmName): Promise<void> {
  arm("fix");
  await fresh();
  await layPlace();
  setPerception(arena.bot, VANILLA);
  await nether(`tp {bot} ${X + 4.5} ${Y} ${Z + 4.5} 180 0`);
  await eventually(() => String(arena.bot.game?.dimension ?? "").includes("nether") && !!arena.bot.entity.onGround, "the bot in the box", 15000);
  await kit();
  await sleep(500);
  arm(which);
}

/** Forward held as a program's key (the guard under it) for `ms`, then let go. */
async function forward(ms: number): Promise<string> {
  const bot = arena.bot;
  // On the ground first (the tp's first tick), so that every rep's walk begins from the same rest.
  await eventually(() => !!bot.entity.onGround, "the bot on the ground", 3000);
  await sleep(300);
  bot.setControlState("forward", true);
  await sleep(ms);
  bot.setControlState("forward", false);
  return "forward let go";
}

/** The walled drill's cell away from the column (its ring clear of the column and of the corner where a fire is put out). */
const W = { x: X + 3, z: Z - 3 };

/** The eight cells round (x, z) at the feet and the head netherrack, a roof over the head; the column's cells lava again. */
async function wallIn(x: number, z: number): Promise<void> {
  await fillIn(x - 1, Y, z - 1, x + 1, Y + 1, z + 1, "minecraft:netherrack");
  if (x - 1 === X - 1 && z - 1 === Z - 1) await fillIn(X - 1, Y, Z - 1, X - 1, Y + 1, Z - 1, "minecraft:lava[level=8]");
  await fillIn(x, Y, z, x, Y + 1, z, "minecraft:air");
  await nether(`setblock ${x} ${Y + 2} ${z} minecraft:netherrack`);
}

describe("lavaedge1: the server's touch of lava (tobycm1 run 40 burned standing 0.0004 inside a lavafall's cell)", () => {
  test("walled: the owner's limit: a body walled in that burns (by fire, after a lava touch, beside the lavafall) keeps its reactions; no escape_lava in either arm", { skip: !want("walled") }, async (t) => {
    const variants = (process.env.LAVAEDGE1_WALLED ?? "fire,afterLava,beside").split(",").filter(Boolean);
    const out: Record<string, Record<string, Measured[]>> = {};
    for (const v of variants) {
      out[v] = {};
      const cell = v === "beside" ? { x: X, z: Z } : W;
      const start = { x: cell.x + 0.5, z: cell.z + 0.5 };
      for (const which of ARMS) {
        out[v][which] = [];
        for (let rep = 1; rep <= REPS; rep++) {
          await ready(which);
          await wallIn(cell.x, cell.z);
          await sleep(1000);
          const fireIn = async (): Promise<string> => {
            await sleep(1000);
            const r = await nether(`setblock ${cell.x} ${Y} ${cell.z} minecraft:fire`);
            await sleep(9000);
            return `fire set: ${r}`;
          };
          const pre = v === "afterLava"
            ? async (): Promise<void> => {
                await nether(`setblock ${cell.x} ${Y} ${cell.z} minecraft:lava`);
                await sleep(150);
                await nether(`setblock ${cell.x} ${Y} ${cell.z} minecraft:air`);
                await eventually(() => arena.bot.blockAt(new Vec3(cell.x, Y, cell.z))?.name === "air", "the lava gone", 3000);
              }
            : undefined;
          const m = await measure(`walled-${v}-${which}-${rep}`, start, v === "afterLava" ? async () => (await sleep(10000), "waited") : fireIn, 1000, pre);
          say(t, `walled-${v}`, which, rep, m);
          out[v][which].push(m);
        }
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const v of Object.keys(out)) {
      for (const which of Object.keys(out[v])) {
        for (const m of out[v][which]) {
          assert.ok(!m.reactions.some((r) => r.startsWith("escape_lava")), `${v} ${which}: ${m.reactions.join(" | ")}`);
          assert.equal(m.deaths, 0);
          assert.equal(m.inLava, 0, `${v} ${which}: never in the lava`);
        }
      }
      const names = (which: string): string => [...new Set((out[v][which] ?? []).flatMap((m) => m.reactions.map((r) => r.split(":")[0])))].sort().join(",");
      t.diagnostic(`walled-${v}: reactions line {${names("line")}} fix {${names("fix")}}`);
    }
    if (out.afterLava?.fix) for (const m of out.afterLava.fix) assert.ok(m.lavaHurts >= 1, "the lava touch hurt as lava (the watch had a hurt to answer)");
  });

  test("stand: put where run 40 stood, mc.wait: the line burns with no reaction; the watch and the fix take the way out", { skip: !want("stand") }, async (t) => {
    const out: Record<string, Measured[]> = {};
    for (const which of ARMS) {
      out[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await ready(which);
        const m = await measure(`stand-${which}-${rep}`, STAND, async () => {
          const r = await arena.body.runProgram("await mc.wait(6000); return mc.observe().position;", { timeoutMs: 10000 });
          return `${r.status}${r.error ? ` ${JSON.stringify(r.error).slice(0, 200)}` : ""}`;
        }, 3000);
        say(t, "stand", which, rep, m);
        out[which].push(m);
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const m of out.line ?? []) {
      assert.ok(m.lavaHurts >= 1, "the server burns the line's body where run 40 stood");
      assert.ok(!m.reactions.some((r) => r.startsWith("escape_lava")), m.reactions.join(" | "));
    }
    for (const m of out.watch ?? []) {
      assert.ok(m.reactions.some((r) => /^escape_lava: a lava hurt that nothing answered/.test(r)), m.reactions.join(" | "));
      assert.equal(m.deaths, 0);
    }
    for (const m of out.fix ?? []) {
      assert.ok(m.reactions.some((r) => r === "escape_lava: in lava"), m.reactions.join(" | "));
      assert.equal(m.deaths, 0);
      assert.ok(m.lavaHurts <= 1, `lava hurts ${m.lavaHurts}`);
      // lavaedge1b: a step aside to the cell's middle, no pearl.
      if (lavaAsideKnobs.step) {
        assert.equal(m.pearls, 0, m.lines.join(" | "));
        assert.ok(m.lines.some((l) => /stepped aside to the middle of/.test(l)), m.lines.join(" | "));
      }
    }
  });

  test("walk: forward toward the column, the guard under it: the line rests inside the cell by less than 0.001 and burns; the fix rests a hair off", { skip: !want("walk") }, async (t) => {
    // The start whose line rest is run 40's: a first walk's rest, the start moved by what is missing.
    await ready("line");
    const probeStart = { x: STAND.x, z: Z + 1.5 };
    const probe = await measure("walk-probe", probeStart, () => forward(4000), 500);
    const startZ = probeStart.z + (STAND.z - probe.rest.z);
    t.diagnostic(`probe rest ${f4(probe.rest)}: the start at z ${startZ.toFixed(5)}`);
    const out: Record<string, Measured[]> = {};
    for (const which of ARMS) {
      out[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await ready(which);
        const m = await measure(`walk-${which}-${rep}`, { x: STAND.x, z: startZ }, () => forward(4000), 3000);
        say(t, "walk", which, rep, m);
        out[which].push(m);
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const m of out.fix ?? []) {
      assert.equal(m.lavaHurts, 0, `the fix rested at ${f4(m.rest)}`);
      assert.equal(m.inLava, 0);
      assert.equal(m.deaths, 0);
    }
  });
});
