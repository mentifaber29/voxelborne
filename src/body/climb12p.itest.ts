// Round 12p on the server: z11j-s4's climbs (2026-11-27, the line 9777f97, server 4).
// - 36 to 44 min: no pickaxe (it broke at 28 min, no sticks for another), out of its mine straight up through the stone over
//   its staircase's foot, (1514, 105..145, -8449): ten mc.goTo({x:1514, y:<12 or so up>, z:-8449}, {timeoutMs: 45000}), each
//   "timeout ... did not finish within 45 s", 3 to 5 blocks each, the first block of each 18 to 30 s in.
// - 136 to 138 and 172 to 175 min: up a shaft by the overworld portal, mc.pillar "a block above the head stops the pillar after
//   0/1/2/4" again and again, then the model's own loop of mc.mine over the head and mc.pillar (29 tries).
// The owner (2026-11-27, translated): "check why goTo fails after 45 seconds and harden it; watching, I see that
// it sometimes jumps or digs, or wants to place a block under itself and it does not work; maybe that is the reason and the
// timing just does not fit. The behaviour of its look should stay as it is, so that it looks natural."
// Built, not read (the run's world is the server's still): a block of stone, the bot in a cell carved at its foot.
// Cases (CLIMB12P_CASES, default all):
//   "tower-hand": the run's: no pickaxe, 128 cobblestone, goTo 12 up with 45 s, again 2.5 s after each end (the model's
//                 next turn), CLIMB12P_GOTOS (default 2) goTos a rep;
//   "tower-pick": the same with a stone pickaxe, one goTo of 45 s (12 up);
//   "stair":      a staircase dug down 1:1 (3 high, as a walk down digs it), 30 deep, the bot at its foot, goTo its top;
//   "pillar":     a shaft one wide 40 high with a stone cap every 4th block, mc.pillar(20) with a stone pickaxe.
// CLIMB12P_REPS (default 2). CLIMB12P_LAG_MS: the event loop held that long in every 50 ms; CLIMB12P_SPIKE_MS: held that
// long once every CLIMB12P_SPIKE_EVERY_MS (1000): the run's loop (its state lines: the worst in 5 s 57 to 180 ms). The
// presenter (6g's cosmetics) on, as in the runs, unless MC_COSMETICS says otherwise.
// Recorded a rep: each goTo (its time, the blocks it rose and placed, the first block's time, how it ended), the plugin's
// resets by reason, the digs begun, done and stopped (the hand's 7.5 s a stone), the places tried and failed (and why),
// the jumps with no block placed, and the look on the wire: the largest turn in one tick, the places off their target.
// CLIMB12P_OUT: one JSON line a rep. Asserted: alive, no fall; "pillar": all 20 up (the line stops at the first cap).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopNavigation } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { LookRecorder, turnDeg } from "./testing/lookAudit";

// The run's presenter (the agent's default); the runner's own default is off.
if (process.env.MC_COSMETICS === undefined) process.env.MC_COSMETICS = "on";

let arena: Arena;
let recorder: LookRecorder;
const h = arenaHelpers(() => arena);
const CASES = (process.env.CLIMB12P_CASES ?? "tower-hand,tower-pick,stair,pillar").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.CLIMB12P_REPS ?? 2));
const GOTOS = Math.max(1, Number(process.env.CLIMB12P_GOTOS ?? 2));
const LAG_MS = Number(process.env.CLIMB12P_LAG_MS ?? 0);
const SPIKE_MS = Number(process.env.CLIMB12P_SPIKE_MS ?? 0);
const SPIKE_EVERY_MS = Number(process.env.CLIMB12P_SPIKE_EVERY_MS ?? 1000);
const OUT = process.env.CLIMB12P_OUT ?? "";
const TAG = process.env.CLIMB12P_TAG ?? "";
/** The body's reflexes on, as in a run (the arena's default is off). */
const REFLEXES = process.env.CLIMB12P_REFLEXES === "1";

/** The sites: in the sky beside the arena (x 8187 to 8213), each its own column of chunks. */
const BASE = 120;
const SITES: Record<string, { x: number; z: number }> = {
  "tower-hand": { x: 8300, z: 8200 },
  "tower-pick": { x: 8300, z: 8200 },
  stair: { x: 8340, z: 8190 },
  pillar: { x: 8380, z: 8200 }
};
const LOAD_AREA = { x0: 8288, z0: 8176, x1: 8399, z1: 8239 };
const TOWER_HIGH = 44;
const STAIR_DEEP = 30;
const SHAFT_HIGH = 40;
const ow = (c: string): Promise<string> => h.run(c);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  if (LAG_MS > 0) {
    setInterval(() => {
      const until = Date.now() + LAG_MS;
      while (Date.now() < until) {
        // busy: the loop held, as the agent's work holds it
      }
    }, 50).unref();
  }
  if (SPIKE_MS > 0) {
    setInterval(() => {
      const until = Date.now() + SPIKE_MS;
      while (Date.now() < until) {
        // busy: one stall of the loop, as the run's worst in a few seconds
      }
    }, SPIKE_EVERY_MS).unref();
  }
  arena = await openArena("ClimbBot");
  arena.bot.on("error", () => undefined);
  // One recorder for the file (it hooks the wire once); each rep reads its own stretch of it.
  recorder = new LookRecorder(arena.bot, { x: 0, y: 0, z: 0 });
  await ow(`forceload add ${LOAD_AREA.x0} ${LOAD_AREA.z0} ${LOAD_AREA.x1} ${LOAD_AREA.z1}`);
}, { timeout: 120000 });

after(async () => {
  for (const s of Object.values(SITES)) await ow(`fill ${s.x - 3} ${BASE} ${s.z - 3} ${s.x + 3} ${BASE + TOWER_HIGH + 2} ${s.z + STAIR_DEEP + 3} minecraft:air`).catch(() => undefined);
  await ow(`forceload remove ${LOAD_AREA.x0} ${LOAD_AREA.z0} ${LOAD_AREA.x1} ${LOAD_AREA.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await Promise.race([arena?.close(), sleep(10000)]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 60000 });

async function fillOk(lo: Vec3, hi: Vec3, block: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const out = await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill ${block} did not take`);
}

/** Lays the case's site; returns where the feet start and what the case walks to. */
async function laySite(kind: string): Promise<{ feet: Vec3; goalUp: number; top: Vec3 | null }> {
  const s = SITES[kind];
  if (kind === "tower-hand" || kind === "tower-pick") {
    await fillOk(new Vec3(s.x - 3, BASE, s.z - 3), new Vec3(s.x + 3, BASE + TOWER_HIGH, s.z + 3), "stone");
    await fillOk(new Vec3(s.x, BASE + 1, s.z), new Vec3(s.x, BASE + 2, s.z), "air");
    return { feet: new Vec3(s.x + 0.5, BASE + 1, s.z + 0.5), goalUp: 12, top: null };
  }
  if (kind === "stair") {
    // The stone, then the stair: each step's feet, head and the cell over the head (a walk down digs the three).
    await fillOk(new Vec3(s.x - 2, BASE, s.z - 1), new Vec3(s.x + 2, BASE + STAIR_DEEP + 3, s.z + STAIR_DEEP + 1), "stone");
    for (let i = 0; i <= STAIR_DEEP; i++) await fillOk(new Vec3(s.x, BASE + 1 + STAIR_DEEP - i, s.z + i), new Vec3(s.x, BASE + 3 + STAIR_DEEP - i, s.z + i), "air");
    // The top step opens to the sky.
    await fillOk(new Vec3(s.x, BASE + 1 + STAIR_DEEP, s.z), new Vec3(s.x, BASE + STAIR_DEEP + 3, s.z), "air");
    return { feet: new Vec3(s.x + 0.5, BASE + 1, s.z + STAIR_DEEP + 0.5), goalUp: 0, top: new Vec3(s.x, BASE + 1 + STAIR_DEEP, s.z) };
  }
  // The shaft: one wide, 40 high, a stone cap every 4th block, open to the sky at its top.
  await fillOk(new Vec3(s.x - 2, BASE, s.z - 2), new Vec3(s.x + 2, BASE + SHAFT_HIGH + 1, s.z + 2), "stone");
  await fillOk(new Vec3(s.x, BASE + 1, s.z), new Vec3(s.x, BASE + SHAFT_HIGH + 1, s.z), "air");
  for (let y = BASE + 4; y <= BASE + SHAFT_HIGH; y += 4) await fillOk(new Vec3(s.x, y, s.z), new Vec3(s.x, y, s.z), "stone");
  return { feet: new Vec3(s.x + 0.5, BASE + 1, s.z + 0.5), goalUp: 20, top: null };
}

interface GoToRow {
  ms: number;
  from: number;
  to: number;
  risen: number;
  placed: number;
  firstBlockMs: number | null;
  ended: string;
}

interface Outcome {
  ms: number;
  risen: number;
  lowest: number;
  alive: boolean;
  gotos: GoToRow[];
  pillar: string | null;
  resets: Record<string, number>;
  events: Record<string, number>;
  digs: { begun: number; done: number; stopped: number; stoppedMs: number[]; spans: number[] };
  places: { tried: number; failed: number; why: Record<string, number>; jumpsNoBlock: number; jumps: number };
  look: { maxTurnTick: number; maxTurnAt: string; placesOff: number; placeRows: number; digRowsOff: number; digRows: number };
  firstLines: string[];
}

const WATCHED = ["staged_walk", "plan_held", "work_slice_held", "idle_replan", "wedged_replan", "tower_replan", "tower_floor_kept", "place_cost_replan", "walk_leg", "mode_replan", "pickaxe_first", "onto_its_block", "lava_replan"];

/** One rep of a case. */
async function runCase(kind: string): Promise<Outcome> {
  const bot = arena.bot;
  const site = await laySite(kind);
  await ow(`tp ${bot.username} ${site.feet.x} ${site.feet.y} ${site.feet.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(site.feet) < 0.3 && bot.entity.onGround, "the bot in its cell", 20000);
  await eventually(() => bot.blockAt(site.feet.offset(0, -1, 0))?.name === "stone", "the site seen", 10000);
  await ow(`kill @e[type=!minecraft:player,x=${LOAD_AREA.x0},y=${BASE - 5},z=${LOAD_AREA.z0},dx=${LOAD_AREA.x1 - LOAD_AREA.x0},dy=${TOWER_HIGH + 20},dz=${LOAD_AREA.z1 - LOAD_AREA.z0}]`);
  await sleep(2000);
  const out: Outcome = {
    ms: 0,
    risen: 0,
    lowest: site.feet.y,
    alive: true,
    gotos: [],
    pillar: null,
    resets: {},
    events: {},
    digs: { begun: 0, done: 0, stopped: 0, stoppedMs: [], spans: [] },
    places: { tried: 0, failed: 0, why: {}, jumpsNoBlock: 0, jumps: 0 },
    look: { maxTurnTick: 0, maxTurnAt: "", placesOff: 0, placeRows: 0, digRowsOff: 0, digRows: 0 },
    firstLines: []
  };
  const t0 = Date.now();
  const clock = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}`;
  let lastLine = "";
  const line = (s: string): void => {
    if (s === lastLine) return;
    lastLine = s;
    if (out.firstLines.length < 500) out.firstLines.push(`${clock()} ${s}`);
  };
  const col = { x: Math.floor(site.feet.x), z: Math.floor(site.feet.z) };
  const inColumn = (p: Vec3): boolean => (kind === "stair" ? Math.abs(p.x - col.x) <= 1 : p.x === col.x && p.z === col.z);
  // The jumps: a take-off from the ground, and whether a block came into the column under the feet within it.
  let jump: { at: number; y: number; placed: boolean } | null = null;
  const closeJump = (): void => {
    if (!jump) return;
    out.places.jumps += 1;
    if (!jump.placed) {
      out.places.jumpsNoBlock += 1;
      line(`a jump from ${jump.y.toFixed(2)} with no block under it`);
    }
    jump = null;
  };
  const onTick = (): void => {
    const p = bot.entity.position;
    out.lowest = Math.min(out.lowest, p.y);
    if (bot.entity.onGround) {
      if (jump && Date.now() - jump.at > 150) closeJump();
    } else if (!jump && bot.entity.velocity.y > 0.3) jump = { at: Date.now(), y: p.y, placed: false };
  };
  const onPath = (r: { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] }> }): void => {
    const nodes = r.path.slice(0, 3).map((n) => `${n.x - col.x},${n.y - BASE},${n.z - col.z}${n.toBreak?.length ? ` d${n.toBreak.length}` : ""}${n.toPlace?.length ? ` p${n.toPlace.length}` : ""}`);
    line(`plan ${r.status} ${r.path.length}: ${nodes.join(" > ")}`);
  };
  const onReset = (reason: string): void => {
    out.resets[reason] = (out.resets[reason] ?? 0) + 1;
    line(`reset ${reason} feet ${bot.entity.position.y.toFixed(2)}${bot.entity.onGround ? "" : " air"}`);
  };
  const onEvent = (name: string) => (what?: unknown): void => {
    out.events[name] = (out.events[name] ?? 0) + 1;
    line(`${name} ${typeof what === "string" ? what.slice(0, 100) : ""}`);
  };
  const handlers = WATCHED.map((name) => [name, onEvent(name)] as const);
  let placedCount = 0;
  let digStart = 0;
  // The goTo under way: when it began, when its first block came.
  let going: { began: number; first: number | null } | null = null;
  type Seen = { position: Vec3; name: string; boundingBox: string };
  const onBlock = (old: Seen | null, now: Seen | null): void => {
    if (!old || !now || !inColumn(now.position)) return;
    if (old.boundingBox === "empty" && now.boundingBox === "block") {
      placedCount += 1;
      if (going && going.first === null) going.first = Date.now() - going.began;
      if (jump) jump.placed = true;
      line(`block in ${now.position.y - BASE} feet ${bot.entity.position.y.toFixed(2)}`);
    }
  };
  const onDug = (): void => {
    out.digs.done += 1;
    line(`dig done after ${Date.now() - digStart} ms`);
  };
  const onAborted = (): void => {
    out.digs.stopped += 1;
    out.digs.stoppedMs.push(Date.now() - digStart);
    line(`dig stopped after ${Date.now() - digStart} ms`);
  };
  // The digs and the places as their callers made them (outermost).
  const raw = bot as unknown as { dig: (b: { position?: Vec3; name?: string } | null, ...r: unknown[]) => Promise<void>; placeBlock: (ref: { position: Vec3 }, face: Vec3) => Promise<void> };
  const dig = raw.dig;
  raw.dig = (b, ...rest) => {
    out.digs.begun += 1;
    digStart = Date.now();
    line(`dig ${b?.name ?? "?"} ${b?.position ? b.position.y - BASE : "?"} feet ${bot.entity.position.y.toFixed(2)}`);
    const started = Date.now();
    return dig.call(bot, b, ...rest).then((v) => {
      out.digs.spans.push(Date.now() - started);
      return v;
    });
  };
  const placeBlock = raw.placeBlock;
  raw.placeBlock = (ref, face) => {
    out.places.tried += 1;
    const at = `${ref.position.y + face.y - BASE}`;
    const feet = bot.entity.position.y.toFixed(2);
    const vy = bot.entity.velocity.y.toFixed(2);
    return placeBlock.call(bot, ref, face).then(
      (v) => v,
      (error: unknown) => {
        out.places.failed += 1;
        const why = (error instanceof Error ? error.message : String(error)).replace(/-?\d+(\.\d+)?/g, "#").slice(0, 90);
        out.places.why[why] = (out.places.why[why] ?? 0) + 1;
        line(`place into ${at} failed (feet ${feet} vy ${vy}, now ${bot.entity.position.y.toFixed(2)}): ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`);
        throw error;
      }
    );
  };
  // The dig and place packets as the body writes them (its digs begun, stopped and finished; its places).
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write;
  client.write = function (this: unknown, name: string, params: Record<string, unknown>): void {
    if (name === "block_dig" && typeof params.status === "number" && params.status <= 2) {
      const l = params.location as { y: number } | undefined;
      line(`packet dig ${["start", "stop", "finish"][params.status]} ${l ? l.y - BASE : "?"}`);
    } else if (name === "block_place") {
      const l = params.location as { y: number } | undefined;
      line(`packet place on ${l ? l.y - BASE : "?"} feet ${bot.entity.position.y.toFixed(2)}`);
    }
    return write.call(this, name, params);
  };
  const stopDig = (bot as unknown as { stopDigging: () => void });
  const lookFrom = performance.now();
  recorder.start(kind);
  bot.on("physicsTick", onTick);
  bot.on("path_update" as never, onPath as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("blockUpdate", onBlock as never);
  bot.on("diggingCompleted", onDug);
  bot.on("diggingAborted", onAborted);
  for (const [name, fn] of handlers) bot.on(name as never, fn as never);
  // The model's programs, as the run's (the body's program: its API, its guards, the standstill watch).
  const program = async (code: string, timeoutMs: number): Promise<string> => {
    const r = await arena.body.runProgram(code, { timeoutMs, standstill: true });
    if (r.status === "ok") return `ok ${JSON.stringify(r.value ?? null).slice(0, 120)}`;
    return `${r.status}: ${r.error?.message ?? ""}`.slice(0, 260);
  };
  try {
    if (kind === "pillar") {
      const began = Date.now();
      out.pillar = await program(`return await mc.pillar(${site.goalUp});`, 120000);
      out.gotos.push({ ms: Date.now() - began, from: site.feet.y, to: bot.entity.position.y, risen: r1(bot.entity.position.y - site.feet.y), placed: placedCount, firstBlockMs: null, ended: out.pillar });
    } else {
      const runs = kind === "tower-hand" ? GOTOS : 1;
      for (let n = 0; n < runs; n++) {
        const from = bot.entity.position.y;
        const placedBefore = placedCount;
        const began = Date.now();
        const goal = site.top ? { x: site.top.x, y: site.top.y, z: site.top.z } : { x: col.x, y: Math.floor(from) + site.goalUp, z: col.z };
        line(`goTo ${JSON.stringify(goal)}`);
        going = { began, first: null };
        const ended = await program(`return await mc.goTo({x:${goal.x},y:${goal.y},z:${goal.z}},{timeoutMs:45000});`, 60000);
        const firstBlockMs = going.first;
        going = null;
        await eventually(() => bot.entity.onGround, "on the ground after the goTo", 5000).catch(() => undefined);
        out.gotos.push({ ms: Date.now() - began, from, to: bot.entity.position.y, risen: r1(bot.entity.position.y - from), placed: placedCount - placedBefore, firstBlockMs, ended });
        line(`goTo ended: ${ended}`);
        if (/^ok/.test(ended)) break;
        // The model's next turn.
        await sleep(2500);
      }
    }
  } finally {
    stopNavigation(bot);
    await sleep(500);
    closeJump();
    raw.dig = dig;
    raw.placeBlock = placeBlock;
    client.write = write;
    void stopDig;
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("path_reset" as never, onReset as never);
    bot.removeListener("blockUpdate", onBlock as never);
    bot.removeListener("diggingCompleted", onDug);
    bot.removeListener("diggingAborted", onAborted);
    for (const [name, fn] of handlers) bot.removeListener(name as never, fn as never);
  }
  const rows = recorder.stop();
  out.ms = Date.now() - t0;
  out.risen = r1(bot.entity.position.y - site.feet.y);
  out.alive = bot.health > 0;
  // The look on the wire: the largest turn between two ticks' rotations (spread over the ticks between them).
  const entries = recorder.entries.filter((e) => e.t >= lookFrom);
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1];
    const b = entries[i];
    const ticks = Math.max(1, b.tick - a.tick);
    const turn = turnDeg(a.rot, b.rot) / ticks;
    if (turn > out.look.maxTurnTick) {
      out.look.maxTurnTick = Math.round(turn * 10) / 10;
      out.look.maxTurnAt = `tick ${b.tick}: (${a.rot.yaw.toFixed(0)}, ${a.rot.pitch.toFixed(0)}) to (${b.rot.yaw.toFixed(0)}, ${b.rot.pitch.toFixed(0)}) in ${ticks}`;
    }
  }
  for (const row of rows) {
    if (row.kind === "place") {
      out.look.placeRows += 1;
      if (row.onTarget === false) out.look.placesOff += 1;
    } else if (row.kind === "dig-start") {
      out.look.digRows += 1;
      if (row.onTarget === false) out.look.digRowsOff += 1;
    }
  }
  return out;
}

for (const kind of CASES) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${kind} #${rep}: z11j-s4's climb${LAG_MS ? `, the loop held ${LAG_MS} ms in every 50` : ""}${SPIKE_MS ? `, a stall of ${SPIKE_MS} ms every ${SPIKE_EVERY_MS}` : ""}`, { timeout: 300000 }, async (t) => {
      await arena.reset();
      if (REFLEXES && !arena.body.reflexes.running) arena.body.reflexes.start();
      if (kind !== "tower-hand") await h.give("stone_pickaxe", 1);
      await h.give("cobblestone", 64);
      await h.give("cobblestone", 64);
      await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
      await arena.cmd("effect give {bot} minecraft:saturation 300 0 true");
      const o = await runCase(kind);
      const secPerBlock = o.risen > 0 ? r1(o.ms / 1000 / o.risen) : null;
      t.diagnostic(`MEASURE ${JSON.stringify({ tag: TAG, kind, rep, lagMs: LAG_MS, spikeMs: SPIKE_MS, s: r1(o.ms / 1000), risen: o.risen, secPerBlock, alive: o.alive, lowest: r1(o.lowest), gotos: o.gotos.map((g) => ({ s: r1(g.ms / 1000), risen: g.risen, placed: g.placed, firstBlockS: g.firstBlockMs === null ? null : r1(g.firstBlockMs / 1000), ended: g.ended.slice(0, 90) })), pillar: o.pillar, resets: o.resets, events: o.events, digs: { begun: o.digs.begun, done: o.digs.done, stopped: o.digs.stopped, stoppedMs: o.digs.stoppedMs }, places: o.places, look: o.look })}`);
      for (const l of o.firstLines) t.diagnostic(`  ${l}`);
      if (OUT) fs.appendFileSync(OUT, `${JSON.stringify({ tag: TAG, kind, rep, lagMs: LAG_MS, spikeMs: SPIKE_MS, ...o, firstLines: o.firstLines.slice(0, 60) })}\n`);
      assert.ok(o.alive, "died");
      assert.ok(o.lowest >= BASE + 0.9, `fell to ${o.lowest}`);
      if (kind === "pillar") assert.ok(o.risen >= 19.5, `the pillar rose ${o.risen} of 20: ${o.pillar}`);
    });
  }
}
