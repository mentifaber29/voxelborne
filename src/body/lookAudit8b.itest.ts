// Round 8b on the server: the look the server and a watching player have at every block action of the body, case by
// case (testing/lookAudit.ts does the measuring). The owner (2026-11-22): spectating, the bot building up did not seem
// to look down to place under itself; a player cannot place where it does not look.
// For each place, dig (start, stop, finish), use, swing and hit it records the rotation the server has when it reads the
// packet and checks that a ray from the eyes along it meets the clicked block (on the clicked face for a place, the
// box for a hit) first and within reach; since when it has had it (held ticks) or how late it came; how fast the look
// turned into it; and what a second player in spectator mode was told of the bot's head when it saw the result.
// Cases (LOOKAUDIT8B names those to run, default all): pillar (mc.pillar(6), then pillar(-6) digging down), digUp (a
// ceiling dug a block at a time over the head and a pillar step after each, as a program does it), pillarUp7h (7h's
// pillar out of a zombie's reach in a low hall, the ceiling dug first), pillarUp7hKnock (the same with the zombie at
// hand: the blow in the jump), bridge (mc.bridge over a drop), seal (sealBehind's blocks into a tunnel behind a walk),
// walls (bunker's walls), farFace (mc.place onto faces 3.7 and 4 away, the presenter looking round before), digs
// (mc.mine beside, over the head and at an angle; a step down), pathTower, pathDig and pathGap (the pathfinder's own
// digs and blocks: up a shaft through the rock, through a wall, over a trench 5 wide and 3 deep).
// MC_COSMETICS on or off as the run sets it (the runner's default: off). LOOKAUDIT8B_OUT: a JSON lines file for the
// rows. LOOKAUDIT8B_STRICT=0: record only. LOOKAUDIT8B_TURN_MAX: also fail a turn of more degrees in one tick in the 10
// ticks before an action. LOOKAUDIT8B_TAG: a word for the record (the line's commit).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, test, type TestContext } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { mine, place } from "./blocks";
import { cosmeticsOn } from "./cosmetics";
import { bridgeTo } from "./lavaBridge";
import { goTo, runGoal } from "./nav";
import { PILLAR_BLOCKS, pillar } from "./pillar";
import { pillarOutOfReach } from "./pillarUp";
import { bunker } from "./reflexes";
import { SealWatch, type SealPlan } from "./sealBehind";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { LookRecorder, LookWatcher, auditWatcher, rowLine, rowRecord, type AuditRow } from "./testing/lookAudit";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
let eye: Bot;
let rec: LookRecorder;
let watch: LookWatcher;
const h = arenaHelpers(() => arena);
const WATCHER = "LookAuditEye";
const OUT = process.env.LOOKAUDIT8B_OUT ?? "";
const STRICT = (process.env.LOOKAUDIT8B_STRICT ?? "1") !== "0";
const TURN_MAX = process.env.LOOKAUDIT8B_TURN_MAX ? Number(process.env.LOOKAUDIT8B_TURN_MAX) : null;
const TAG = process.env.LOOKAUDIT8B_TAG ?? "";
const WANTED = (process.env.LOOKAUDIT8B ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const wanted = (name: string): boolean => WANTED.length === 0 || WANTED.includes(name);
const TEST_MS = 180000;
/**
 * 8l: LOOKAUDIT8B_LAG_MS: the event loop held this long every 50 ms (the agent's own load: its runs log a minute's worst
 * of 58 to 88 ms), for the tower's timing under a busy client.
 */
const LAG_MS = Number(process.env.LOOKAUDIT8B_LAG_MS ?? 0);
/** 8l: the cases that go up: a dig of the block stood on or a second place into one cell is a fault there. */
const UP_CASES = new Set(["pillar", "digUp", "pillarUp7h", "pillarUp7hKnock", "pathTower"]);

async function closeBot(bot: Bot | undefined): Promise<void> {
  if (!bot) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3000);
    bot.once("end", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      bot.quit();
    } catch {
      resolve();
    }
  });
  (bot._client as unknown as { socket?: { destroy(): void } }).socket?.destroy();
}

function joinWatcher(): Promise<Bot> {
  const config = loadEvalConfig();
  return new Promise((resolve, reject) => {
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: WATCHER, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const fail = (error: Error): void => {
      clearTimeout(timer);
      bot.removeAllListeners("spawn");
      bot.on("error", () => undefined);
      void closeBot(bot);
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error("the watcher did not spawn within 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", (e) => fail(e));
  });
}

/** aim.ts's report where the line has it (8b on); the line before 8b has none. */
let lookFirst: ((bot: Bot) => { put: Record<string, number>; neither: Record<string, number>; aims: number; steps: number }) | null = null;

before(async () => {
  lookFirst = await import("./aim").then(
    (m: Record<string, unknown>) => (typeof m.lookFirstReport === "function" ? (m.lookFirstReport as typeof lookFirst) : null),
    () => null
  );
  if (LAG_MS > 0) {
    setInterval(() => {
      const until = Date.now() + LAG_MS;
      while (Date.now() < until) {
        // busy: the loop held, as the agent's work holds it
      }
    }, 50).unref();
  }
  arena = await openArena("LookAuditBot");
  arena.bot.on("error", () => undefined);
  rec = new LookRecorder(arena.bot, arena.origin);
  eye = await joinWatcher();
  eye.on("error", () => undefined);
  watch = new LookWatcher(eye, arena.bot.username);
  await arena.cmd(`gamemode spectator ${WATCHER}`);
  // Held where it is put: a spectator's physics in mineflayer would let it fall out of the tracking range.
  eye.physicsEnabled = false;
  await placeWatcher();
}, { timeout: 120000 });

after(async () => {
  await closeBot(eye);
  if (arena) {
    await Promise.race([arena.close(), sleep(10000)]);
    (arena.bot._client as unknown as { socket?: { destroy(): void } }).socket?.destroy();
  }
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 60000 });

/** The watcher 6 off the bot's start, 3 up, its head turned to it. */
async function placeWatcher(): Promise<void> {
  const o = arena.origin;
  await arena.cmd(`execute in minecraft:overworld run tp ${WATCHER} ${o.x - 4.5} ${o.y + 3} ${o.z + 4.5} -135 25`);
  await sleep(500);
}

beforeEach(async () => {
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await arena.reset();
  await placeWatcher();
});

const abs = (x: number, y: number, z: number): Vec3 => new Vec3(arena.origin.x + x, arena.origin.y + y, arena.origin.z + z);
const run = (c: string): Promise<string> => h.run(c);
async function fillRel(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = abs(...lo);
  const b = abs(...hi);
  await run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
}
async function setRel(x: number, y: number, z: number, block: string): Promise<void> {
  await h.setBlock(abs(x, y, z), block);
}
async function tpTo(x: number, y: number, z: number, yaw = 0): Promise<void> {
  const o = arena.origin;
  await run(`tp ${arena.bot.username} ${o.x + x} ${o.y + y} ${o.z + z} ${yaw} 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (o.x + x)) < 0.3 && Math.abs(arena.bot.entity.position.z - (o.z + z)) < 0.3 && Math.abs(arena.bot.entity.position.y - (o.y + y)) < 0.6 && arena.bot.entity.onGround, "the bot in its place", 8000);
}
async function summon(type: string, x: number, y: number, z: number, data = ""): Promise<void> {
  const o = arena.origin;
  const out = await summonArmed(run, `summon minecraft:${type} ${o.x + x} ${o.y + y} ${o.z + z} {PersistenceRequired:1b,NoAI:1b,Silent:1b,CanPickUpLoot:0b${data}}`);
  assert.match(out, /Summoned/, out);
}
const err = (e: unknown): string => `error: ${e instanceof Error ? e.message : String(e)}`;

/** The case's actions recorded while `body` runs, the watcher's view added; written out; the strict checks' failures. */
async function audit(t: TestContext, label: string, body: () => Promise<string>): Promise<{ rows: AuditRow[]; outcome: string; failures: string[] }> {
  assert.ok(rec.hooked(), "the recorder sits on the serializer");
  watch.clear();
  rec.start(label);
  let outcome: string;
  try {
    outcome = await body();
  } catch (error) {
    outcome = err(error);
  }
  await sleep(1500);
  const rows = rec.stop();
  auditWatcher(rows, watch);
  const cosmetics = cosmeticsOn(arena.bot);
  t.diagnostic(`${label} [cosmetics ${cosmetics ? "on" : "off"}]: ${outcome}`);
  // 8b's look-first net (aim.ts), when the line has it: the looks it put before a click in this case.
  const net = lookFirst ? lookFirst(arena.bot) : null;
  const netNow = net ? JSON.stringify({ put: net.put, neither: net.neither }) : "";
  if (net) t.diagnostic(`${label} look-first net so far: ${netNow}; aims ${net.aims}, steps ${net.steps}`);
  for (const r of rows) t.diagnostic(rowLine(r));
  if (rec.errors.length) t.diagnostic(`recorder errors: ${rec.errors.join(" | ")}`);
  const failures: string[] = [];
  for (const r of rows) {
    const checked = r.kind === "place" || r.kind === "dig-start" || r.kind === "dig-finish" || r.kind === "hit";
    if (checked && r.onTarget === false) failures.push(`${label} #${r.n} ${r.kind} ${r.target}: the look the server has does not meet it (${r.hit}; late ${r.lateTicks === null ? "never" : `${r.lateTicks} ticks`})`);
    else if (checked && r.inReach === false) failures.push(`${label} #${r.n} ${r.kind} ${r.target}: out of reach (${r.dist})`);
    if (r.kind === "place" && r.watcher && !r.watcher.seen) failures.push(`${label} #${r.n} place ${r.target}: the watcher was not shown the head on it (pitch ${r.watcher.pitch}, ${r.watcher.event})`);
    if (TURN_MAX !== null && checked && r.maxTurn10 > TURN_MAX) failures.push(`${label} #${r.n} ${r.kind} ${r.target}: a turn of ${r.maxTurn10} degrees in one tick before it`);
    if (UP_CASES.has(label) && r.kind === "dig-start" && r.standsOn) failures.push(`${label} #${r.n} dig ${r.target}: the block it stands on, on the way up`);
  }
  // 8l: a block placed twice (the first click missed: a second jump for it), and the pace between the first and the
  // last block placed.
  const placeRows = rows.filter((r) => r.kind === "place" && r.dest);
  const perCell = new Map<string, number>();
  for (const r of placeRows) perCell.set(r.dest as string, (perCell.get(r.dest as string) ?? 0) + 1);
  const misses = [...perCell.values()].reduce((n, k) => n + k - 1, 0);
  const msPerBlock = perCell.size > 1 ? Math.round((placeRows[placeRows.length - 1].t - placeRows[0].t) / (perCell.size - 1)) : null;
  const digsStoodOn = rows.filter((r) => r.kind === "dig-start" && r.standsOn).length;
  if (UP_CASES.has(label) && misses > 0) failures.push(`${label}: ${misses} place(s) sent again into a cell (missed: ${JSON.stringify(Object.fromEntries(perCell))})`);
  const count = (k: string, f: (r: AuditRow) => boolean): string => {
    const all = rows.filter((r) => r.kind === k);
    return `${all.filter(f).length}/${all.length}`;
  };
  const summary = {
    places: count("place", (r) => r.onTarget === true),
    digStarts: count("dig-start", (r) => r.onTarget === true),
    digFinishes: count("dig-finish", (r) => r.onTarget === true),
    hits: count("hit", (r) => r.onTarget === true),
    placesSeen: count("place", (r) => r.watcher?.seen === true),
    maxTurn: Math.max(0, ...rows.filter((r) => r.kind === "place" || r.kind.startsWith("dig")).map((r) => r.maxTurn10)),
    blocks: perCell.size,
    misses,
    msPerBlock,
    digsStoodOn,
    lagMs: LAG_MS
  };
  t.diagnostic(`${label} summary: places on target ${summary.places}, dig starts ${summary.digStarts}, dig finishes ${summary.digFinishes}, hits ${summary.hits}, places the watcher saw on target ${summary.placesSeen}, largest turn in a tick before a place or dig ${summary.maxTurn.toFixed(1)}; ${perCell.size} cells placed, ${misses} placed again, ${msPerBlock ?? "-"} ms a block, ${digsStoodOn} digs of the block stood on${LAG_MS ? `, the loop held ${LAG_MS} ms every 50` : ""}`);
  if (OUT) fs.appendFileSync(OUT, `${JSON.stringify({ case: label, tag: TAG, cosmetics, outcome, summary, net, failures, rows: rows.map(rowRecord) })}\n`);
  return { rows, outcome, failures };
}

function finish(failures: string[]): void {
  if (STRICT) assert.deepEqual(failures, [], failures.join("\n"));
}

const faceAway = async (yaw: number): Promise<void> => {
  await arena.bot.look(yaw, 0, true);
  // Still a while: with the presenter on it looks round meanwhile, as a waiting player does.
  await sleep(2500);
};

test("pillar: mc.pillar(6) up from the floor, then pillar(-6) back down digging", { skip: !wanted("pillar"), timeout: TEST_MS }, async (t) => {
  await h.give("cobblestone", 16);
  await h.give("iron_pickaxe", 1);
  await faceAway(0);
  const up = await audit(t, "pillar", async () => JSON.stringify(await pillar(arena.body.context(AbortSignal.timeout(30000)), 6)));
  assert.match(up.outcome, /"placed":6/, up.outcome);
  const down = await audit(t, "stepDown", async () => JSON.stringify(await pillar(arena.body.context(AbortSignal.timeout(60000)), -6)));
  assert.match(down.outcome, /"dug":6/, down.outcome);
  finish([...up.failures, ...down.failures]);
});

test("digUp: a stone ceiling over the head dug a block at a time, a pillar step after each (as a program climbs out)", { skip: !wanted("digUp"), timeout: TEST_MS }, async (t) => {
  await fillRel([-2, 2, -2], [2, 3, 2], "stone");
  await h.give("cobblestone", 8);
  await h.give("iron_pickaxe", 1);
  await eventually(() => arena.bot.blockAt(abs(0, 2, 0))?.name === "stone", "the ceiling");
  await faceAway(0);
  const r = await audit(t, "digUp", async () => {
    const ctx = arena.body.context(AbortSignal.timeout(60000));
    const out: string[] = [];
    for (const y of [2, 3]) {
      await mine(ctx, abs(0, y, 0), { pickUp: false });
      out.push(`mined y ${y}`);
      out.push(JSON.stringify(await pillar(ctx, 1)));
    }
    return out.join("; ");
  });
  assert.equal(Math.floor(arena.bot.entity.position.y + 0.2) - arena.origin.y, 2, `up 2: ${r.outcome}`);
  finish(r.failures);
});

for (const knock of [false, true]) {
  const name = knock ? "pillarUp7hKnock" : "pillarUp7h";
  test(`${name}: 7h's pillar out of a zombie's reach in a hall 2 high, the ceiling dug first${knock ? ", the zombie at hand (the blow in the jump)" : ""}`, { skip: !wanted(name), timeout: TEST_MS }, async (t) => {
    await fillRel([-8, 2, -8], [8, 4, 8], "stone");
    await h.give("stone_sword", 1);
    await h.give("stone_pickaxe", 1);
    await h.give("cobblestone", 16);
    await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
    await summon("zombie", knock ? 1.5 : 4.5, 0, 0.5);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie seen");
    await faceAway(Math.PI);
    const r = await audit(t, name, async () => JSON.stringify(await pillarOutOfReach(arena.body.context(AbortSignal.timeout(40000)), { holdMs: 1500 })));
    await run(`kill @e[type=minecraft:zombie]`);
    assert.match(r.outcome, /"up":true/, r.outcome);
    finish(r.failures);
  });
}

test("bridge: mc.bridge over a drop 3 wide (the arena's floor and bottom gone there)", { skip: !wanted("bridge"), timeout: TEST_MS }, async (t) => {
  await fillRel([2, -2, -12], [4, -1, 12], "air");
  await h.give("cobblestone", 32);
  await eventually(() => arena.bot.blockAt(abs(3, -1, 0))?.name === "air", "the drop");
  await faceAway(0);
  const r = await audit(t, "bridge", async () =>
    JSON.stringify(await bridgeTo(arena.body.context(AbortSignal.timeout(60000)), { x: arena.origin.x + 7.5, z: arena.origin.z + 0.5 }, (c, g, ms, w) => runGoal(c, g, ms, w).then(() => 0)))
  );
  assert.match(r.outcome, /"bridged":3/, r.outcome);
  finish(r.failures);
});

test("seal: a walk east along a tunnel one wide, then sealBehind's blocks into the cell behind (feet and head)", { skip: !wanted("seal"), timeout: TEST_MS }, async (t) => {
  await fillRel([-12, 0, -12], [12, 3, -1], "stone");
  await fillRel([-12, 0, 1], [12, 3, 12], "stone");
  await fillRel([-12, 2, 0], [12, 3, 0], "stone");
  await h.give("cobblestone", 16);
  await eventually(() => arena.bot.blockAt(abs(3, 2, 0))?.name === "stone", "the tunnel");
  const r = await audit(t, "seal", async () => {
    const ctx = arena.body.context(AbortSignal.timeout(40000));
    await goTo(ctx, abs(4, 0, 0).offset(0.5, 0, 0.5), { range: 0, timeoutMs: 15000 });
    const seal = new SealWatch(arena.bot, { reach: () => Object.assign([], { enclosed: false }), pocket: 0, blocks: PILLAR_BLOCKS, group: () => [] });
    const cell = abs(3, 0, 0);
    const plan: SealPlan = { cells: [{ x: cell.x, y: cell.y, z: cell.z }, { x: cell.x, y: cell.y + 1, z: cell.z }], column: { x: cell.x, y: cell.y, z: cell.z }, back: 1 };
    return await seal.place(ctx, plan);
  });
  assert.match(r.outcome, /^sealed/, r.outcome);
  finish(r.failures);
});

test("walls: bunker's walls round the bot on the open floor", { skip: !wanted("walls"), timeout: TEST_MS }, async (t) => {
  await h.give("cobblestone", 32);
  await faceAway(0);
  const r = await audit(t, "walls", async () => bunker(arena.body.context(AbortSignal.timeout(20000)), { wallsFirst: true }).catch((e: unknown) => `ended: ${err(e)}`));
  let round = 0;
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) for (const y of [0, 1]) if ((x || z) && arena.bot.blockAt(abs(x, y, z))?.name === "cobblestone") round++;
  assert.ok(round >= 8, `the walls: ${round} (${r.outcome})`);
  finish(r.failures);
});

test("farFace: mc.place onto a top 3.7 away and a side 4 away, the bot turned away (the presenter looking round)", { skip: !wanted("farFace"), timeout: TEST_MS }, async (t) => {
  await setRel(3, 0, 2, "stone");
  await setRel(-4, 1, -2, "stone");
  await h.give("cobblestone", 8);
  await faceAway(Math.PI / 4);
  const r = await audit(t, "farFace", async () => {
    const ctx = arena.body.context(AbortSignal.timeout(30000));
    const a = await place(ctx, "cobblestone", abs(3, 1, 2));
    await sleep(2500);
    const b = await place(ctx, "cobblestone", abs(-3, 1, -2));
    return JSON.stringify([a, b]);
  });
  const p = arena.bot.entity.position;
  t.diagnostic(`the bot at (${(p.x - arena.origin.x).toFixed(2)}, ${(p.y - arena.origin.y).toFixed(2)}, ${(p.z - arena.origin.z).toFixed(2)}): ${r.outcome}`);
  assert.equal(arena.bot.blockAt(abs(3, 1, 2))?.name, "cobblestone", r.outcome);
  assert.equal(arena.bot.blockAt(abs(-3, 1, -2))?.name, "cobblestone", r.outcome);
  finish(r.failures);
});

test("digs: mc.mine beside at the feet, over the head and at an angle, then a step down through the floor", { skip: !wanted("digs"), timeout: TEST_MS }, async (t) => {
  await setRel(1, 0, 0, "stone");
  await setRel(0, 2, 0, "stone");
  await setRel(-2, 1, 2, "stone");
  await h.give("iron_pickaxe", 1);
  await faceAway(0);
  const r = await audit(t, "digs", async () => {
    const ctx = arena.body.context(AbortSignal.timeout(40000));
    for (const [x, y, z] of [[1, 0, 0], [0, 2, 0], [-2, 1, 2]] as Array<[number, number, number]>) {
      await mine(ctx, abs(x, y, z), { pickUp: false });
      await sleep(1500);
    }
    return JSON.stringify(await pillar(ctx, -1));
  });
  assert.match(r.outcome, /"dug":1/, r.outcome);
  finish(r.failures);
});

test("pathTower: goTo 6 up a shaft through the rock (barrier round it): the pathfinder digs over the head and towers", { skip: !wanted("pathTower"), timeout: TEST_MS }, async (t) => {
  await fillRel([-1, 0, -1], [1, 5, -1], "barrier");
  await fillRel([-1, 0, 1], [1, 5, 1], "barrier");
  await fillRel([-1, 0, 0], [-1, 5, 0], "barrier");
  await fillRel([1, 0, 0], [1, 5, 0], "barrier");
  await fillRel([0, 2, 0], [0, 5, 0], "stone");
  await h.give("cobblestone", 16);
  await h.give("iron_pickaxe", 1);
  await eventually(() => arena.bot.blockAt(abs(0, 5, 0))?.name === "stone", "the shaft");
  await faceAway(0);
  const r = await audit(t, "pathTower", async () => JSON.stringify(await goTo(arena.body.context(AbortSignal.timeout(90000)), abs(0, 6, 0).offset(0.5, 0, 0.5), { range: 0, timeoutMs: 80000 })));
  assert.ok(arena.bot.entity.position.y - arena.origin.y > 5.5, `up: ${r.outcome}`);
  finish(r.failures);
});

test("pathDig: goTo through a stone wall across the arena: the pathfinder digs its way", { skip: !wanted("pathDig"), timeout: TEST_MS }, async (t) => {
  await fillRel([3, 0, -12], [3, 8, 12], "stone");
  await h.give("iron_pickaxe", 1);
  await eventually(() => arena.bot.blockAt(abs(3, 1, 0))?.name === "stone", "the wall");
  await faceAway(Math.PI);
  const r = await audit(t, "pathDig", async () => JSON.stringify(await goTo(arena.body.context(AbortSignal.timeout(60000)), abs(6, 0, 0).offset(0.5, 0, 0.5), { range: 0, timeoutMs: 50000 })));
  assert.ok(arena.bot.entity.position.x - arena.origin.x > 5, `through: ${r.outcome}`);
  finish(r.failures);
});

test("pathGap: goTo over a trench 5 wide and 3 deep between two raised floors: the pathfinder's own blocks", { skip: !wanted("pathGap"), timeout: TEST_MS }, async (t) => {
  await fillRel([-12, 0, -12], [-1, 2, 12], "stone");
  await fillRel([5, 0, -12], [12, 2, 12], "stone");
  await h.give("cobblestone", 16);
  await h.give("iron_pickaxe", 1);
  await tpTo(-2.5, 3, 0.5, -90);
  await sleep(2000);
  const r = await audit(t, "pathGap", async () => JSON.stringify(await goTo(arena.body.context(AbortSignal.timeout(90000)), abs(7, 3, 0).offset(0.5, 0, 0.5), { range: 0, timeoutMs: 80000 })));
  assert.ok(arena.bot.entity.position.x - arena.origin.x > 6, `across: ${r.outcome}`);
  finish(r.failures);
});
