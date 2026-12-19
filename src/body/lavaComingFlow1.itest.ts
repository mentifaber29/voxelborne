// Server drills of round flow1 (docs/phases/flow1.md, lavaComing.ts): tobyclara1 run 21 (2026-12-11, 69 min, "Toby burned to
// death" in the Nether) stood still a cell before a lava front that a new spring had begun to run 30 s before, and the lava ran
// into its cells; escape_lava came only then. The drills lay the case in a box of barriers in the Nether (lava runs there as in
// the run: 7 cells, a cell every half second), the bot in the run's kit (iron armour, a golden helmet), the reflexes on, the
// vanilla profile, natural spawning off. One cell of lava set at the program's start (half a second in), then:
//   front: a source on the floor 6 east of the bot; the program `mc.wait(15000)` (the body still, as under the guard's let-go);
//   fall:  a source in the air 6 over the floor, 2 east of the bot (a spring's fall that lands beside it); `mc.wait(15000)`;
//   walk:  a source on the floor 5 east; the program a goTo 9 east (the model's goTo toward the front, the run's last walk).
// FLOW1 names the drills (a comma list; all by default), FLOW1_ARMS the arms (line: lavaComingKnobs.step off, as before the
// round; fix: on; both by default), FLOW1_REPS the reps (default 2), FLOW1_LOG a directory for the samples.
// Each rep: one MEASURE line: seconds with the box in lava (sampled every 100 ms), the hurts of lava and of fire, all health
// lost, deaths, the reflexes' lines. The fix: never in lava, no death, a step_from_lava line; the line: in lava on front.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { inventoryCount } from "./items";
import { lavaComingKnobs } from "./lavaComing";
import { inLavaNow } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.FLOW1_REPS ?? 2);
const ONLY = (process.env.FLOW1 ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.FLOW1_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const LOG_DIR = process.env.FLOW1_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** The box's middle cell (the bot's feet), its floor one under. */
const X = 1500;
const Y = 70;
const Z = 1500;
/** The floor is 2·HALF+1 wide; the box of barriers round it one more, HIGH over the floor. */
const HALF = 10;
const HIGH = 12;

before(async () => {
  arena = await openArena("Flow1");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  await nether(`forceload add ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`);
  await fillIn(X - HALF - 1, Y - 2, Z - HALF - 1, X + HALF + 1, Y + HIGH, Z + HALF + 1, "minecraft:barrier");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`fill ${X - HALF} ${Y} ${Z - HALF} ${X + HALF} ${Y + HIGH - 1} ${Z + HALF} minecraft:air`).catch(() => undefined);
  await nether(`forceload remove ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`).catch(() => undefined);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The line (flow1's knob off: no step back, as before the round), or the fix. */
function arm(which: "line" | "fix"): void {
  lavaComingKnobs.step = which === "fix";
}

/** A fill in the Nether, tried again while the chunks load. */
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
 * The floor of netherrack and the air over it laid again (the last rep's lava gone), every item and mob in the box killed. A
 * body still burning from the last rep is put out first: water set in the box's middle and the bot in it until it burns no more.
 */
async function layBox(): Promise<void> {
  await fillIn(X - HALF, Y, Z - HALF, X + HALF, Y + HIGH - 1, Z + HALF, "minecraft:air");
  await fillIn(X - HALF, Y - 1, Z - HALF, X + HALF, Y - 1, Z + HALF, "minecraft:netherrack");
  if (arena.bot.entity && onFire(arena.bot.entity)) {
    await nether(`setblock ${X} ${Y} ${Z} minecraft:water`);
    await nether(`tp {bot} ${X + 0.5} ${Y} ${Z + 0.5} -90 0`);
    await eventually(() => !onFire(arena.bot.entity), "the fire put out", 10000);
    await fillIn(X - HALF, Y, Z - HALF, X + HALF, Y + HIGH - 1, Z + HALF, "minecraft:air");
  }
  await fillIn(X - HALF, Y - 1, Z - HALF, X + HALF, Y - 1, Z + HALF, "minecraft:netherrack");
  await nether(`kill @e[type=!minecraft:player,x=${X - HALF},y=${Y - 1},z=${Z - HALF},dx=${2 * HALF},dy=${HIGH},dz=${2 * HALF}]`);
}

/** tobyclara1 run 21's armour at its death: iron, a golden helmet; an iron sword, a shield, blocks and cooked meat. */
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
  await cmd("give {bot} minecraft:cobblestone 32");
  await cmd("give {bot} minecraft:cooked_porkchop 16");
  await eventually(() => inventoryCount(bot, "cooked_porkchop") >= 16 && inventoryCount(bot, "cobblestone") >= 32, "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
}

const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;

interface Measured {
  program: string;
  /** Seconds with the box in lava. */
  inLava: number;
  lavaHurts: number;
  fireHurts: number;
  lost: number;
  deaths: number;
  lines: string[];
  at: Vec3;
}

/** The reflexes on, the lava set `lavaAfterMs` into the program, the program once, then `tailMs` more; sampled every 100 ms. */
async function measure(label: string, program: string, o: { lava: Vec3; lavaAfterMs: number; timeoutMs: number; tailMs: number }): Promise<Measured> {
  const bot = arena.bot;
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  let health = bot.health;
  let lost = 0;
  let deaths = 0;
  let lavaHurts = 0;
  let fireHurts = 0;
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
    if (type === "lava") lavaHurts++;
    if (type === "in_fire" || type === "on_fire") fireHurts++;
    samples.push(`${stamp()} hurt ${type}`);
  };
  const onDeath = (): void => {
    deaths++;
    samples.push(`${stamp()} DEATH at ${f1(bot.entity.position)}`);
  };
  const onStart = (d: { name: string; why: string }): void => void samples.push(`${stamp()} reaction ${d.name}: ${String(d.why).slice(0, 160)}`);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let ended = false;
  let endedAt = 0;
  let inLava = 0;
  let lastLog = 0;
  let lastTick = Date.now();
  let lavaSet = false;
  try {
    arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs: o.timeoutMs }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 300)}` : ""}`;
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
      if (!lavaSet && now - t0 >= o.lavaAfterMs) {
        lavaSet = true;
        void nether(`setblock ${o.lava.x} ${o.lava.y} ${o.lava.z} minecraft:lava`).then((r) => samples.push(`${stamp()} lava set at ${f1(o.lava)}: ${r}`));
      }
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      const inNow = bot.health > 0 && inLavaNow(bot);
      if (inNow) inLava += dt;
      if (now - lastLog >= 500) {
        lastLog = now;
        samples.push(`${stamp()} bot ${f1(bot.entity.position)} ${bot.entity.onGround ? "g" : "a"}${inNow ? " LAVA" : ""} health ${bot.health.toFixed(1)} reacting ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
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
  return { program: outcome, inLava: Math.round(inLava * 10) / 10, lavaHurts, fireHurts, lost: Math.round(lost * 10) / 10, deaths, lines, at: bot.entity.position.clone() };
}

function say(t: TestContext, name: string, which: string, rep: number, m: Measured): void {
  const line = `MEASURE flow1 ${name} ${which} rep ${rep}: in lava ${m.inLava} s, lava hurts ${m.lavaHurts}, fire hurts ${m.fireHurts}, lost ${m.lost}, deaths ${m.deaths}, at ${f1(m.at)}; program ${m.program.slice(0, 160)}; ${m.lines.join(" | ").slice(0, 900)}`;
  t.diagnostic(line);
  console.log(line);
}

/** Each arm's reps of one drill: the box laid again, the bot in its middle facing east, the kit, the drill. */
async function drill(t: TestContext, name: string, o: { lava: { dx: number; dy: number; dz: number }; program: string; timeoutMs: number; tailMs: number }): Promise<Record<string, Measured[]>> {
  const out: Record<string, Measured[]> = {};
  for (const which of ARMS) {
    out[which] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      await layBox();
      setPerception(arena.bot, VANILLA);
      await nether(`tp {bot} ${X + 0.5} ${Y} ${Z + 0.5} -90 0`);
      await eventually(() => String(arena.bot.game?.dimension ?? "").includes("nether") && arena.bot.entity.position.distanceTo(new Vec3(X + 0.5, Y, Z + 0.5)) < 0.6 && !!arena.bot.entity.onGround, "the bot in the box", 15000);
      await kit();
      await sleep(500);
      arm(which);
      const m = await measure(`${name}-${which}-${rep}`, o.program, { lava: new Vec3(X + o.lava.dx, Y + o.lava.dy, Z + o.lava.dz), lavaAfterMs: 500, timeoutMs: o.timeoutMs, tailMs: o.tailMs });
      say(t, name, which, rep, m);
      out[which].push(m);
    }
  }
  arm("fix");
  setPerception(arena.bot, OPEN);
  return out;
}

const WAIT = (ms: number): string => `await mc.wait(${ms}); return mc.observe().position;`;

describe("flow1: a step back from lava running toward the body (tobyclara1 run 21 burned to death after a lava front ran into it)", () => {
  test("front: a source 6 east on the floor, the body still in mc.wait: the line stands in the lava; the fix steps back before it is there", { skip: !want("front") }, async (t) => {
    const out = await drill(t, "front", { lava: { dx: 6, dy: 0, dz: 0 }, program: WAIT(15000), timeoutMs: 20000, tailMs: 5000 });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.equal(m.inLava, 0, `in lava ${m.inLava} s`);
      assert.equal(m.lavaHurts, 0);
      assert.equal(m.fireHurts, 0);
      assert.ok(m.lines.some((l) => /^step_from_lava: .*away from the lava running in/.test(l)), m.lines.join(" | "));
    }
    for (const m of out.line ?? []) assert.ok(m.inLava > 0 || m.lavaHurts > 0, `the line was never in the lava: the drill does not lay the case (${m.lines.join(" | ")})`);
  });

  test("fall: a source 6 over the floor 2 east (a fall that lands beside the body), mc.wait: the fix steps back as it falls", { skip: !want("fall") }, async (t) => {
    const out = await drill(t, "fall", { lava: { dx: 2, dy: 6, dz: 0 }, program: WAIT(15000), timeoutMs: 20000, tailMs: 5000 });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.equal(m.inLava, 0, `in lava ${m.inLava} s`);
      assert.equal(m.lavaHurts, 0);
      assert.equal(m.fireHurts, 0);
    }
  });

  test("walk: a source 5 east on the floor, the program's goTo 9 east toward it: the fix is never in the lava", { skip: !want("walk") }, async (t) => {
    const program = `const r = await mc.goTo({ x: ${X + 9}, y: ${Y}, z: ${Z} }, { range: 1, timeoutMs: 12000 }); log(JSON.stringify(r)); return mc.observe().position;`;
    const out = await drill(t, "walk", { lava: { dx: 5, dy: 0, dz: 0 }, program, timeoutMs: 15000, tailMs: 5000 });
    for (const m of out.fix ?? []) {
      assert.equal(m.deaths, 0);
      assert.equal(m.inLava, 0, `in lava ${m.inLava} s`);
      assert.equal(m.fireHurts, 0);
    }
  });
});
