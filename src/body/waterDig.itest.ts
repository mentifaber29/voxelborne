// Round wdig1 on the server (docs/phases/wdig1.md): a dig from the water (waterDig.ts under blocks.ts's dig of one block, mc.mine's
// and mc.collect's): a block to stand on first, else the keel. Line (waterDigKnobs both off: 928ecdf3 with dig1) against fix, in
// the sky arena, an iron pickaxe and 16 cobblestone carried, mc.mine (blocks.ts mine) on a stone in a basin's wall, the bot put
// into the water at its surface in the middle (feet at -1.2: afloat, the eyes just over the water).
// Cases (WDIG1_CASES, default all):
//  - "shallow": the basin two deep (water y -2..-1 on a floor at -3); the stone at (3, -2, 0) in its wall.
//  - "deepWall": eight deep, the bot beside the wall (x 2.5); the stone at (3, -1, 0), the wall's at the water's top: the stand
//    against the wall (one under it would hide a block of the wall under the stand's top: no stand there, the keel).
//  - "deep": eight deep, the bot in the middle; the stone at (3, -2, 0): no face for a stand, the keel.
//  - "dry": no water, the stone two ahead at the feet (nothing may change).
// Measured each rep: mc.mine's outcome and time, the dig's own time (its start packet to its end), the end's look on the block,
// the stand placed, the ticks the jump was held during the dig and the keel's own count, the lowest the feet went during the dig,
// the stone gone on the server (RCON, this run's own test server) and the dig not a ghost.
// Env: WDIG1_CASES, WDIG1_ARMS (default "line,fix"), WDIG1_REPS (default 3), WDIG1_LOG.
// dig1b (digWatch.ts digWatchKnobs.endKeep): WDIG1_END=line runs every arm with the dig's end as 70d8dd76 wrote it; WDIG1_JAM=1
// holds the event loop 110 ms every 250 ms during each dig, so that mineflayer's physics runs the ticks it owes back to back.
// Run: WDIG1_REPS=3 npm run test:file -- src/body/waterDig.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { fromPacket, lookDirection } from "./aim";
import { mine } from "./blocks";
import { digWatchKnobs } from "./digWatch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { waterDigKnobs, waterDigReport, type WaterDigReport } from "./waterDig";

const ALL = ["shallow", "deepWall", "deep", "dry"];
const CASES = (process.env.WDIG1_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.WDIG1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WDIG1_REPS ?? 3));
const LOG = process.env.WDIG1_LOG ?? "";
const END_LINE = (process.env.WDIG1_END ?? "") === "line";
const JAM = (process.env.WDIG1_JAM ?? "") === "1";

let arena: Arena;
const knobsWere = { ...waterDigKnobs };
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

interface Seen {
  start: number;
  end: number;
  endOn: boolean | null;
  aborted: boolean;
  jumpTicks: number;
  lowestFeet: number;
  lines: string[];
}
let seen: Seen = fresh();
let target: Vec3 | null = null;
let digging = false;
let t0 = 0;
function fresh(): Seen {
  return { start: -1, end: -1, endOn: null, aborted: false, jumpTicks: 0, lowestFeet: Infinity, lines: [] };
}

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
    if (name === "block_dig" && target) {
      const l = params.location as { x: number; y: number; z: number };
      if (new Vec3(l.x, l.y, l.z).equals(target)) {
        const feet = pos ?? bot.entity.position;
        const eyes = feet.offset(0, 1.62, 0);
        const hit = look ? (bot.world.raycast(eyes, lookDirection(fromPacket(look)), 4.51) as unknown as { position: Vec3 } | null) : null;
        const on = !!hit && hit.position.equals(target);
        const at = Date.now() - t0;
        if (params.status === 0) {
          seen.start = at;
          digging = true;
        } else if (params.status === 2) {
          seen.end = at;
          seen.endOn = on;
          digging = false;
        } else if (params.status === 1) {
          seen.aborted = true;
          digging = false;
        }
        seen.lines.push(`${at} ms: dig ${params.status} ${on ? "on" : "off"}, feet y ${(feet.y - arena.origin.y).toFixed(2)}`);
      }
    }
    return write(packet);
  };
  bot.on("physicsTick", () => {
    if (!digging) return;
    if (bot.getControlState("jump")) seen.jumpTicks += 1;
    seen.lowestFeet = Math.min(seen.lowestFeet, bot.entity.position.y - arena.origin.y);
  });
}

before(async () => {
  arena = await openArena("WaterDig_wdig1");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
  if (LOG) fs.writeFileSync(LOG, "");
  digWatchKnobs.on = true;
  digWatchKnobs.endKeep = !END_LINE;
  watchPackets();
  if (JAM) {
    setInterval(() => {
      if (!digging) return;
      const until = Date.now() + 110;
      while (Date.now() < until) {
        // the event loop held: the physics' timer late
      }
    }, 250).unref();
  }
});

after(async () => {
  Object.assign(waterDigKnobs, knobsWere);
  digWatchKnobs.endKeep = true;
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

async function placeCase(name: string): Promise<{ stone: Vec3; at: Vec3 }> {
  const o = arena.at(0, 0, 0);
  if (name === "dry") {
    await ow(`setblock ${cell(0, 0, 2)} minecraft:stone`);
    return { stone: vec(0, 0, 2), at: new Vec3(o.x + 0.5, o.y, o.z + 0.5) };
  }
  const depth = name === "shallow" ? 2 : 8;
  await ow(`fill ${cell(-3, -1 - depth, -3)} ${cell(3, -1, 3)} minecraft:stone`);
  await ow(`fill ${cell(-2, -depth, -2)} ${cell(2, -1, 2)} minecraft:water`);
  const x = name === "deepWall" ? 2.5 : 0.5;
  return { stone: name === "deepWall" ? vec(3, -1, 0) : vec(3, -2, 0), at: new Vec3(o.x + x, o.y - 1.2, o.z + 0.5) };
}

interface Rep {
  arm: string;
  name: string;
  outcome: string;
  ms: number;
  digMs: number;
  endOn: boolean | null;
  aborted: boolean;
  stood: string;
  gone: boolean;
  ghost: boolean;
  jumpTicks: number;
  lowestFeet: number;
  report: WaterDigReport;
}

async function serverHas(p: Vec3, block: string): Promise<boolean> {
  return /passed/i.test(await ow(`execute if block ${p.x} ${p.y} ${p.z} minecraft:${block}`));
}

async function rep(name: string, arm: string): Promise<Rep> {
  const bot = arena.bot;
  const fix = arm === "fix";
  waterDigKnobs.stand = fix;
  waterDigKnobs.keel = fix;
  bot.clearControlStates();
  await arena.reset();
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:iron_pickaxe");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:cobblestone 16");
  await eventually(() => bot.inventory.slots[36]?.name === "iron_pickaxe" && bot.inventory.slots[37]?.name === "cobblestone", "the kit", 8000);
  bot.setQuickBarSlot(0);
  const placed = await placeCase(name);
  await eventually(() => bot.blockAt(placed.stone)?.name === "stone", "the stone", 8000);
  // The client reads the fills a tick after the commands (arena.ts chk2b): the water where the bot goes in before the teleport.
  if (name !== "dry") await eventually(() => bot.blockAt(vec(0, -1, 0))?.name === "water" && bot.blockAt(vec(2, -1, 0))?.name === "water", "the water", 8000);
  // Facing east (the game's yaw -90), level.
  await ow(`tp {bot} ${placed.at.x} ${placed.at.y} ${placed.at.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(placed.at) < 0.3, "the bot at its place", 8000);
  seen = fresh();
  target = placed.stone;
  digging = false;
  const before = { ...waterDigReport(bot) };
  t0 = Date.now();
  let outcome = "ok";
  let stood = "";
  try {
    const r = await mine(arena.body.context(new AbortController().signal), placed.stone, { pickUp: false });
    stood = r.underWater ?? "";
  } catch (e) {
    outcome = e instanceof Error ? e.message : String(e);
  }
  const ms = Date.now() - t0;
  digging = false;
  await sleep(300);
  const gone = !(await serverHas(placed.stone, "stone"));
  const after = waterDigReport(bot);
  const r: Rep = {
    arm,
    name,
    outcome,
    ms,
    digMs: seen.start >= 0 && seen.end >= 0 ? seen.end - seen.start : -1,
    endOn: seen.endOn,
    aborted: seen.aborted,
    stood,
    gone,
    ghost: outcome === "ok" && !gone,
    jumpTicks: seen.jumpTicks,
    lowestFeet: Number.isFinite(seen.lowestFeet) ? Number(seen.lowestFeet.toFixed(2)) : 0,
    report: { stands: after.stands - before.stands, standFailed: after.standFailed - before.standFailed, keels: after.keels - before.keels, riseTicks: after.riseTicks - before.riseTicks }
  };
  log(`REP ${JSON.stringify(r)}`);
  for (const line of seen.lines) log(`  ${line}`);
  target = null;
  bot.clearControlStates();
  return r;
}

test("wdig1: a dig from the water stands on a placed block, else keeps its level, line against fix", { timeout: 60 * 60 * 1000 }, async () => {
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
      const line = `MEASURE ${name} ${arm}${END_LINE ? " (dig1b line)" : ""}${JAM ? " jammed" : ""}: ok ${rs.filter((r) => r.outcome === "ok").length}/${rs.length}, gone ${rs.filter((r) => r.gone).length}, ghosts ${rs.filter((r) => r.ghost).length}, ms ${rs.map((r) => r.ms).join("/")}, dig ms ${rs.map((r) => r.digMs).join("/")}, ends off ${rs.filter((r) => r.endOn === false).length}, aborted ${rs.filter((r) => r.aborted).length}, jump ticks ${rs.map((r) => r.jumpTicks).join("/")}, lowest feet ${rs.map((r) => r.lowestFeet).join("/")}, wdig1 ${JSON.stringify({ stands: sum((r) => r.report.stands), standFailed: sum((r) => r.report.standFailed), keels: sum((r) => r.report.keels), riseTicks: sum((r) => r.report.riseTicks) })}${rs.some((r) => r.outcome !== "ok") ? `, outcomes ${[...new Set(rs.map((r) => r.outcome))].join(" | ")}` : ""}`;
      console.log(line);
      log(line);
    }
  }
  for (const r of reps.filter((x) => x.arm === "fix")) {
    assert.equal(r.outcome, "ok", `${r.name} fix: ${r.outcome}`);
    assert.equal(r.ghost, false, `${r.name} fix: a ghost`);
    assert.notEqual(r.endOn, false, `${r.name} fix: the end off the block`);
  }
  for (const r of reps.filter((x) => x.arm === "fix" && (x.name === "shallow" || x.name === "deepWall"))) assert.equal(r.report.stands, 1, `${r.name} fix: no stand`);
});
