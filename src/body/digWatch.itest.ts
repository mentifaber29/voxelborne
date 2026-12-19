// Round dig1 on the server (docs/phases/dig1.md): a dig follows its block with the look tick by tick, ends when the progress is
// there under each tick's conditions, and is given up when the block leaves the crosshair (digWatch.ts, under vanilla.ts's bot.dig).
// Line (digWatchKnobs.on false: main 928ecdf3, mineflayer's timer) against fix, in the sky arena, a wooden pickaxe on stone (1.15 s
// on dry ground, 28.75 s in water off the ground).
// Cases (DIG1_CASES, default all):
//  - "sink": tobyclara2 6-2's case built: a basin of water 8 deep (x and z -2..2) in the arena's floor, the bot on a stone in the
//    middle at the surface (eyes over the water), the floor's block at the basin's edge (3, -1, 0) dug; once the dig's start has
//    gone out the stone under the bot is made water, and it sinks to the basin's floor.
//  - "away": dry ground, the stone two blocks ahead at the feet's level dug while the bot walks back (the back key from the dig's
//    start for one second): the block leaves the reach.
//  - "dry": the same stone dug standing (the fix must not be slower).
// Judged at every packet the server gets (after every wrapper): the dig's start and end with the look and position last written,
// "on" the block first or "off"; the look packets while the dig went on; the dig's own outcome and time; when the server's block
// turned air, read by RCON (this run's own test server) every 100 ms up to 12 s after the start (35 s in "sink": its server's own
// break goes on at the pace of a body off the ground in water, 28.75 s).
// Env: DIG1_CASES, DIG1_ARMS (default "line,fix"), DIG1_REPS (default 3), DIG1_LOG.
// Run: DIG1_REPS=3 npm run test:file -- src/body/digWatch.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { fromPacket, lookDirection } from "./aim";
import { digWatchKnobs, digWatchReport, type DigWatchReport } from "./digWatch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = ["sink", "away", "dry"];
const CASES = (process.env.DIG1_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.DIG1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.DIG1_REPS ?? 3));
const LOG = process.env.DIG1_LOG ?? "";
const WATCH_MS = 12_000;
const SINK_WATCH_MS = 35_000;

let arena: Arena;
const knobWas = digWatchKnobs.on;
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

interface Seen {
  starts: Array<{ at: number; on: boolean }>;
  ends: Array<{ at: number; on: boolean; distance: number }>;
  aborts: number;
  looks: number;
  lines: string[];
}
let seen: Seen = fresh();
let target: Vec3 | null = null;
let digging = false;
let startedAt = 0;
function fresh(): Seen {
  return { starts: [], ends: [], aborts: 0, looks: 0, lines: [] };
}

/** The bot's packets as the server gets them: the look and position last written; the dig's start and end judged. */
function watchPackets(): void {
  const bot = arena.bot;
  const client = bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }) => boolean } };
  const write = client.serializer.write.bind(client.serializer);
  let pos: Vec3 | null = null;
  let look: { yaw: number; pitch: number } | null = null;
  client.serializer.write = (packet) => {
    const { name, params } = packet;
    if ((name === "position" || name === "position_look") && typeof params.x === "number") pos = new Vec3(params.x, params.y as number, params.z as number);
    if ((name === "look" || name === "position_look") && typeof params.yaw === "number") {
      const next = { yaw: params.yaw, pitch: params.pitch as number };
      if (digging && look && (Math.abs(next.yaw - look.yaw) > 1e-3 || Math.abs(next.pitch - look.pitch) > 1e-3)) seen.looks += 1;
      look = next;
    }
    if (name === "block_dig" && target) {
      const l = params.location as { x: number; y: number; z: number };
      const cell = new Vec3(l.x, l.y, l.z);
      if (cell.equals(target)) {
        const feet = pos ?? bot.entity.position;
        const eyes = feet.offset(0, 1.62, 0);
        const hit = look ? (bot.world.raycast(eyes, lookDirection(fromPacket(look)), 4.51) as unknown as { position: Vec3 } | null) : null;
        // The block itself as the world has it (mineflayer's air after its end is not the server's).
        const on = !!hit && hit.position.equals(cell);
        const distance = eyes.distanceTo(cell.offset(0.5, 0.5, 0.5));
        const at = Date.now() - startedAt;
        if (params.status === 0) {
          seen.starts.push({ at, on });
          digging = true;
        }
        if (params.status === 2) {
          seen.ends.push({ at, on, distance });
          digging = false;
        }
        if (params.status === 1) {
          seen.aborts += 1;
          digging = false;
        }
        seen.lines.push(`${at} ms: dig ${params.status} ${on ? "on" : "off"}, eyes ${distance.toFixed(2)} from it, feet y ${(feet.y - arena.origin.y).toFixed(2)}`);
      }
    }
    return write(packet);
  };
}

before(async () => {
  arena = await openArena("DigWatch_dig1");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
  if (LOG) fs.writeFileSync(LOG, "");
  watchPackets();
});

after(async () => {
  digWatchKnobs.on = knobWas;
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

async function placeCase(name: string): Promise<{ stone: Vec3; stand?: Vec3 }> {
  if (name === "sink") {
    await ow(`fill ${cell(-3, -9, -3)} ${cell(3, -1, 3)} minecraft:stone`);
    await ow(`fill ${cell(-2, -8, -2)} ${cell(2, -1, 2)} minecraft:water`);
    await ow(`setblock ${cell(0, -1, 0)} minecraft:stone`);
    return { stone: vec(3, -1, 0), stand: vec(0, -1, 0) };
  }
  await ow(`setblock ${cell(0, 0, 2)} minecraft:stone`);
  return { stone: vec(0, 0, 2) };
}

interface Rep {
  arm: string;
  name: string;
  outcome: string;
  digMs: number;
  /** When the server's block turned air (ms after the dig was called), or -1 within WATCH_MS. */
  airAt: number;
  /** The server's block still there when the dig returned well. */
  ghost: boolean;
  starts: number;
  startsOff: number;
  ends: number;
  endsOff: number;
  aborts: number;
  looks: number;
  report: DigWatchReport;
}

async function serverHas(p: Vec3, block: string): Promise<boolean> {
  const reply = await ow(`execute if block ${p.x} ${p.y} ${p.z} minecraft:${block}`);
  return /passed/i.test(reply);
}

async function rep(name: string, arm: string): Promise<Rep> {
  const bot = arena.bot;
  digWatchKnobs.on = arm === "fix";
  bot.clearControlStates();
  await arena.reset();
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:wooden_pickaxe");
  await eventually(() => bot.inventory.slots[36]?.name === "wooden_pickaxe", "the kit", 8000);
  bot.setQuickBarSlot(0);
  const placed = await placeCase(name);
  const o = arena.at(0, 0, 0);
  // Facing south (the game's yaw 0), level.
  await ow(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} 0 0`);
  await eventually(() => bot.blockAt(placed.stone)?.name === "stone" && (!placed.stand || bot.blockAt(placed.stand)?.name === "stone"), "the case's blocks", 8000);
  await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 0.5)) < 0.1, "the bot on its place", 8000);
  await sleep(300);
  seen = fresh();
  target = placed.stone;
  digging = false;
  const before = { ...digWatchReport(bot) };
  startedAt = Date.now();
  const stone = bot.blockAt(placed.stone);
  if (!stone) throw new Error("no stone");
  let outcome = "ok";
  let digMs = -1;
  const dig = bot.dig(stone, true).then(
    () => {
      digMs = Date.now() - startedAt;
    },
    (e: unknown) => {
      digMs = Date.now() - startedAt;
      outcome = e instanceof Error ? e.message : String(e);
    }
  );
  // The case's own move once the dig's start has gone out.
  await eventually(() => seen.starts.length > 0 || digMs >= 0, "the dig's start", 5000).catch(() => undefined);
  if (name === "sink" && placed.stand) await ow(`setblock ${placed.stand.x} ${placed.stand.y} ${placed.stand.z} minecraft:water`);
  if (name === "away") {
    bot.setControlState("back", true);
    setTimeout(() => bot.setControlState("back", false), 1000);
  }
  await dig;
  // A quarter second for the server's tick after the end.
  await sleep(250);
  const ghost = outcome === "ok" && (await serverHas(placed.stone, "stone"));
  let airAt = -1;
  while (Date.now() - startedAt < (name === "sink" ? SINK_WATCH_MS : WATCH_MS)) {
    if (!(await serverHas(placed.stone, "stone"))) {
      airAt = Date.now() - startedAt;
      break;
    }
    await sleep(100);
  }
  bot.clearControlStates();
  const after = digWatchReport(bot);
  const r: Rep = {
    arm,
    name,
    outcome,
    digMs,
    airAt,
    ghost,
    starts: seen.starts.length,
    startsOff: seen.starts.filter((s) => !s.on).length,
    ends: seen.ends.length,
    endsOff: seen.ends.filter((s) => !s.on).length,
    aborts: seen.aborts,
    looks: seen.looks,
    report: { digs: after.digs - before.digs, turns: after.turns - before.turns, lost: after.lost - before.lost, heldEnds: after.heldEnds - before.heldEnds, stalled: after.stalled - before.stalled, still: after.still - before.still }
  };
  log(`REP ${JSON.stringify(r)}`);
  for (const line of seen.lines) log(`  ${line}`);
  target = null;
  return r;
}

test("dig1: a dig keeps its block in the crosshair and ends when the server agrees, line against fix", { timeout: 60 * 60 * 1000 }, async () => {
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
      const line = `MEASURE ${name} ${arm}: ok ${rs.filter((r) => r.outcome === "ok").length}/${rs.length}, dig ms ${rs.map((r) => r.digMs).join("/")}, server air at ${rs.map((r) => r.airAt).join("/")}, ghosts ${rs.filter((r) => r.ghost).length}, starts ${sum((r) => r.starts)} (off ${sum((r) => r.startsOff)}), ends ${sum((r) => r.ends)} (off ${sum((r) => r.endsOff)}), aborts ${sum((r) => r.aborts)}, looks while digging ${rs.map((r) => r.looks).join("/")}, dig1 ${JSON.stringify({ turns: sum((r) => r.report.turns), lost: sum((r) => r.report.lost), heldEnds: sum((r) => r.report.heldEnds), stalled: sum((r) => r.report.stalled) })}${rs.some((r) => r.outcome !== "ok") ? `, outcomes ${[...new Set(rs.map((r) => r.outcome))].join(" | ")}` : ""}`;
      console.log(line);
      log(line);
    }
  }
  for (const r of reps.filter((x) => x.arm === "fix")) {
    assert.equal(r.endsOff, 0, `${r.name} fix: an end with the look off the block`);
    assert.equal(r.ghost, false, `${r.name} fix: the dig returned with the server's block still there`);
    // A block that broke did so by the dig's own end, not after it was given up.
    if (r.outcome !== "ok") assert.equal(r.airAt, -1, `${r.name} fix: given up, and the server broke the block all the same`);
  }
  for (const r of reps.filter((x) => x.arm === "fix" && x.name === "dry")) assert.equal(r.outcome, "ok", "dry fix: the plain dig");
});
