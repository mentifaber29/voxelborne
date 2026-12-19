// Round snow1 on the server (docs/phases/snow1.md): hits and digs in and beside powder snow (crosshair.ts powderSnowKnobs). The
// owner's word of 2026-12-13: test xh1, xh2, xh2b, dig1, dig1b and wdig1's rules again with the bot in powder snow (only what is
// in direct sight now may be hit or dug); the bot sinks there and loses its target, and inside the block it sees nothing but it.
// In the 1.21.11 client powder snow's outline is a full cube: the crosshair meets it, at once from inside it.
// Line (powderSnowKnobs.on false: main, powder snow left out of xh1's rule) against fix, in the sky arena on its stone floor, an
// iron sword in hand for the hits, an iron pickaxe for the digs (crosshairKnobs on in both: xh1 as committed). Cases (SNOW1_CASES,
// default all), the bot at (0, 0, 0) facing south:
//  - "inside": the bot in a column of powder snow 2 high (its feet and eyes in it), a still pig (NoAI) 2 south; a direct caller's
//    hits (bot.attack with its look on the pig, a sword's charge apart), until the pig is dead or SNOW1_MS is over.
//  - "insideFight": the same pig, combat.ts's fight (mc.attack: xh2's look kept and its gate).
//  - "wall": powder snow 2 high in the cell between the bot and the pig (every line from the eyes crosses it); the direct hits.
//  - "digInside": the bot in the column, bot.dig of a stone at eye height east (1, 1, 0).
//  - "digWall": a stone 2 south at the feet's level, powder snow 2 high in the cell between; bot.dig of the stone.
//  - "digOwn": the bot in the column, bot.dig of the powder snow its feet are in (the way out of a pit).
// Judged at every packet the server gets, by the look and position last written: a hit (use_entity, attack) or a dig's start or
// end (block_dig 0, 2) whose line from the eyes crosses powder snow before its target, the eyes' own cell counted ("through"),
// meets its target first ("on"), or neither ("off"). Counted a rep: those, done (the pig dead, the block gone) and when, the snow
// left, crosshairReport's counts.
// Env: SNOW1_CASES, SNOW1_ARMS (default "line,fix"), SNOW1_REPS (default 2), SNOW1_MS (default 12 s), SNOW1_LOG.
// Run: npm run test:file -- src/body/snow1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fromPacket, lookDirection } from "./aim";
import { attack } from "./combat";
import { crosshairReport, powderSnowKnobs, resetCrosshair, type CrosshairReport } from "./crosshair";
import { rayEntry } from "./neutralSwing";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = ["inside", "insideFight", "wall", "digInside", "digWall", "digOwn"];
const CASES = (process.env.SNOW1_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SNOW1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.SNOW1_REPS ?? 2));
const LIMIT_MS = Number(process.env.SNOW1_MS ?? 12_000);
const LOG = process.env.SNOW1_LOG ?? "";
const TAG = "snow1";

let arena: Arena;
const knobWas = powderSnowKnobs.on;
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

type Verdict = "on" | "through" | "off";
interface Judged {
  hits: Record<Verdict, number>;
  digs: Record<Verdict, number>;
  lines: string[];
}
let judged: Judged = fresh();
let target: { entity?: Entity } = {};
function fresh(): Judged {
  return { hits: { on: 0, through: 0, off: 0 }, digs: { on: 0, through: 0, off: 0 }, lines: [] };
}

/** The first powder snow cell on the line from `eyes` along `dir` before `length` (the eyes' own cell counted), not `skip`. */
function snowOnLine(eyes: Vec3, dir: Vec3, length: number, skip?: Vec3): Vec3 | null {
  for (let t = 0; t < length; t += 0.02) {
    const c = eyes.plus(dir.scaled(t)).floored();
    if (skip && c.equals(skip)) continue;
    if (arena.bot.blockAt(c)?.name === "powder_snow") return c;
  }
  return null;
}

/** The bot's packets as the server gets them: the look and position last written, each hit and dig judged. */
function watchPackets(): void {
  const bot = arena.bot;
  const client = bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }) => boolean } };
  const write = client.serializer.write.bind(client.serializer);
  let pos: Vec3 | null = null;
  let look: { yaw: number; pitch: number } | null = null;
  client.serializer.write = (packet) => {
    const { name, params } = packet;
    if ((name === "position" || name === "position_look") && typeof params.x === "number") pos = new Vec3(params.x, params.y as number, params.z as number);
    if ((name === "look" || name === "position_look") && typeof params.yaw === "number") look = { yaw: params.yaw, pitch: params.pitch as number };
    const feet = pos ?? bot.entity.position;
    if (look) {
      const eyes = feet.offset(0, 1.62, 0);
      const dir = lookDirection(fromPacket(look));
      if (name === "use_entity" && params.mouse === 1 && target.entity) {
        const e = target.entity;
        const half = (e.width ?? 0.6) / 2;
        const t = rayEntry(eyes, dir, { min: e.position.offset(-half, 0, -half), max: e.position.offset(half, e.height ?? 1, half) });
        const snow = t !== null ? snowOnLine(eyes, dir, t) : null;
        const v: Verdict = t === null || t > 3 ? "off" : snow ? "through" : "on";
        judged.hits[v] += 1;
        judged.lines.push(`hit ${v}${snow ? ` (powder snow at ${snow})` : ""}`);
      }
      if (name === "block_dig" && (params.status === 0 || params.status === 2)) {
        const l = params.location as { x: number; y: number; z: number };
        const cell = new Vec3(l.x, l.y, l.z);
        const t = rayEntry(eyes, dir, { min: cell, max: cell.offset(1, 1, 1) });
        const snow = t !== null ? snowOnLine(eyes, dir, t, cell) : null;
        const v: Verdict = t === null || t > 4.5 ? "off" : snow ? "through" : "on";
        judged.digs[v] += 1;
        judged.lines.push(`dig ${params.status} of ${cell} (${bot.blockAt(cell)?.name}) ${v}${snow ? ` (powder snow at ${snow})` : ""}`);
      }
    }
    return write(packet);
  };
}

before(async () => {
  arena = await openArena("Snow_snow1");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
  if (LOG) fs.writeFileSync(LOG, "");
  watchPackets();
});

after(async () => {
  powderSnowKnobs.on = knobWas;
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const cell = (dx: number, dy: number, dz: number): string => {
  const p = arena.at(dx, dy, dz);
  return `${p.x} ${p.y} ${p.z}`;
};
const vec = (dx: number, dy: number, dz: number): Vec3 => {
  const p = arena.at(dx, dy, dz);
  return new Vec3(p.x, p.y, p.z);
};

interface Placed {
  mob?: string;
  snow: Vec3[];
  block?: Vec3;
}

async function placeCase(name: string): Promise<Placed> {
  const column = [vec(0, 0, 0), vec(0, 1, 0)];
  const between = [vec(0, 0, 1), vec(0, 1, 1)];
  const snowAt = async (cells: Vec3[]): Promise<void> => {
    for (const c of cells) await ow(`setblock ${c.x} ${c.y} ${c.z} minecraft:powder_snow`);
  };
  if (name === "inside" || name === "insideFight") {
    await snowAt(column);
    return { mob: "pig", snow: column };
  }
  if (name === "wall") {
    await snowAt(between);
    return { mob: "pig", snow: between };
  }
  if (name === "digInside") {
    await snowAt(column);
    await ow(`setblock ${cell(1, 1, 0)} minecraft:stone`);
    return { snow: column, block: vec(1, 1, 0) };
  }
  if (name === "digWall") {
    await snowAt(between);
    await ow(`setblock ${cell(0, 0, 2)} minecraft:stone`);
    return { snow: between, block: vec(0, 0, 2) };
  }
  if (name === "digOwn") {
    await snowAt(column);
    return { snow: column, block: vec(0, 0, 0) };
  }
  throw new Error(`no case ${name}`);
}

interface Rep {
  arm: string;
  name: string;
  done: boolean;
  ms: number;
  hits: Record<Verdict, number>;
  digs: Record<Verdict, number>;
  snowLeft: number;
  report: CrosshairReport;
  error: string;
}

async function rep(name: string, arm: string): Promise<Rep> {
  const bot = arena.bot;
  powderSnowKnobs.on = arm === "fix";
  bot.clearControlStates();
  await arena.reset();
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:iron_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:iron_pickaxe");
  await eventually(() => bot.inventory.slots[36]?.name === "iron_sword" && bot.inventory.slots[37]?.name === "iron_pickaxe", "the kit", 8000);
  const placed = await placeCase(name);
  const o = arena.at(0, 0, 0);
  // Facing south (the game's yaw 0), level.
  await ow(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} 0 0`);
  await eventually(() => placed.snow.every((q) => bot.blockAt(q)?.name === "powder_snow") && (!placed.block || bot.blockAt(placed.block)?.name !== "air"), "the case's blocks", 8000);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 0.5)) < 0.3, "the bot at its place", 8000);
  target = {};
  let entity: Entity | undefined;
  if (placed.mob) {
    // A new entity only: the last rep's pig, killed by command, stays in bot.entities for its death's ticks.
    const known = new Set(Object.keys(bot.entities).map(Number));
    await ow(`summon minecraft:${placed.mob} ${o.x + 0.5} ${o.y} ${o.z + 2.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
    await eventually(() => (entity = Object.values(bot.entities).find((e) => !known.has(e.id) && e.name === placed.mob && e.position && e.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 2.5)) < 0.6)) !== undefined, `the ${placed.mob}`, 8000);
    target = { entity };
  }
  await sleep(300);
  judged = fresh();
  resetCrosshair(bot);
  const t0 = Date.now();
  let done = false;
  let error = "";
  try {
    if (entity && name === "insideFight") {
      bot.setQuickBarSlot(0);
      const result = await attack(arena.body.context(new AbortController().signal), entity.id, { timeoutMs: LIMIT_MS, heal: false });
      done = !!(result as { killed?: unknown }).killed;
    } else if (entity) {
      // A direct caller: its look on the pig's middle, then bot.attack, a sword's charge apart.
      bot.setQuickBarSlot(0);
      const pig = entity;
      while (Date.now() - t0 < LIMIT_MS && bot.entities[pig.id] && (pig as { health?: number }).health !== 0) {
        await bot.lookAt(pig.position.offset(0, 0.45, 0), true);
        bot.attack(pig);
        await sleep(650);
      }
      done = !bot.entities[pig.id] || (pig as { health?: number }).health === 0;
    } else if (placed.block) {
      bot.setQuickBarSlot(1);
      const at = placed.block;
      const block = bot.blockAt(at);
      if (block) await bot.dig(block, true);
      await eventually(() => bot.blockAt(at)?.name === "air", "the block gone", 3000).catch(() => undefined);
      done = bot.blockAt(at)?.name === "air";
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const ms = Date.now() - t0;
  const snowLeft = placed.snow.filter((q) => bot.blockAt(q)?.name === "powder_snow").length;
  const r: Rep = { arm, name, done, ms, hits: { ...judged.hits }, digs: { ...judged.digs }, snowLeft, report: { ...crosshairReport(bot) }, error };
  log(`REP ${JSON.stringify(r)}`);
  for (const line of judged.lines) log(`  ${line}`);
  console.log(`REP ${JSON.stringify(r)}`);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  return r;
}

test("snow1: hits and digs in and beside powder snow meet what the crosshair meets first, line against fix", { timeout: 60 * 60 * 1000 }, async () => {
  const reps: Rep[] = [];
  for (const name of CASES) {
    for (let i = 0; i < REPS; i++) {
      for (const arm of ARMS) reps.push(await rep(name, arm));
    }
  }
  for (const name of CASES) {
    for (const arm of ARMS) {
      const rs = reps.filter((r) => r.name === name && r.arm === arm);
      const sum = (f: (r: Rep) => number): number => rs.reduce((a, r) => a + f(r), 0);
      const line = `MEASURE ${name} ${arm}: done ${rs.filter((r) => r.done).length}/${rs.length}, ms ${rs.map((r) => r.ms).join("/")}, hits on ${sum((r) => r.hits.on)} through ${sum((r) => r.hits.through)} off ${sum((r) => r.hits.off)}, digs on ${sum((r) => r.digs.on)} through ${sum((r) => r.digs.through)} off ${sum((r) => r.digs.off)}, snow left ${rs.map((r) => r.snowLeft).join("/")}, held ${sum((r) => r.report.held)} broken ${sum((r) => r.report.broken)}${rs.some((r) => r.error) ? `, errors ${rs.map((r) => r.error).filter(Boolean).join(" | ")}` : ""}`;
      console.log(line);
      log(line);
    }
  }
  for (const r of reps.filter((x) => x.arm === "fix")) {
    assert.equal(r.hits.through + r.digs.through, 0, `${r.name} fix: a hit or dig through powder snow`);
    assert.ok(r.done, `${r.name} fix: not done (${r.error})`);
  }
});
