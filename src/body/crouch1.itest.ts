// Round crouch1 on the server (crouch.ts, docs/phases/crouch1.md): through a gap only a crouching body fits, with the server
// judging every move. Each case is built in the sky by command inside a settlement's building box (keepClear.ts: no dig and no
// block of the walk there, as in Toby's marketplace), the bot with nothing to build with, and walked with mc.goTo with the knob
// on (the round) and off (the line), on the same server:
//  1. "hole": Toby's hole of 2026-12-15 (pool server 2, turns 46 to 63): the feet on a bottom slab over planks, the
//     floor's one open cell over them, planks at the head's height (two over the slab) west of it over a room on stone, and a way
//     out west at the stone's level. On: out to the way's end; off: "no path", the bot still on the slab.
//  2. "corridor": five cells under top slabs (room 1.5 over stone) between two cells of standing room. On: through to the far
//     end crouching; off: "no path".
// With the knob on the bot stands again at the end (1.8 high, eyes 1.62), and it was not set back by the server on the way.
//
// Run with: npm run test:file -- src/body/crouch1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { crouchKnobs } from "./crouch";
import { keepClear } from "./keepClear";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const r2 = (v: number): number => Math.round(v * 100) / 100;
type P = { x: number; y: number; z: number };

/** The slab's cell of the hole (Toby's (271, 67, -34)); the corridor's west end. Away from the other tests' places in the sky. */
const S = { x: 8300, y: 170, z: 9300 };
const C = { x: 8340, y: 170, z: 9300 };
const OWNER = "crouch1-itest";

async function fill(lo: P, hi: P, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

const at = (o: P, x: number, y: number, z: number): P => ({ x: o.x + x, y: o.y + y, z: o.z + z });

/** Toby's hole round S (offsets from his slab at (271, 67, -34)); its box, and where the way out ends. */
async function buildHole(): Promise<{ lo: P; hi: P; goal: P; start: P }> {
  const lo = at(S, -6, -2, -2);
  const hi = at(S, 3, 4, 2);
  await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await fill(at(lo, -1, -1, -1), at(hi, 1, 1, 1), "minecraft:air");
  await fill(lo, hi, "minecraft:stone");
  await fill(at(S, 0, -1, 0), at(S, 0, -1, 0), "minecraft:oak_planks");
  await fill(S, S, "minecraft:oak_slab[type=bottom]");
  await fill(at(S, 0, 1, 0), at(S, 0, 3, 0), "minecraft:air");
  await fill(at(S, -2, -1, 0), at(S, -1, 1, 0), "minecraft:air");
  await fill(at(S, -2, 2, 0), at(S, -1, 2, 0), "minecraft:oak_planks");
  await fill(at(S, -5, -1, 0), at(S, -3, 0, 0), "minecraft:air");
  return { lo, hi, goal: at(S, -5, -1, 0), start: { x: S.x + 0.6, y: S.y + 0.5, z: S.z + 0.5 } };
}

/** The corridor east from C: standing room at C and C+1, top slabs over x C+2 to C+6 (room 1.5), standing room at C+7 and C+8. */
async function buildCorridor(): Promise<{ lo: P; hi: P; goal: P; start: P }> {
  const lo = at(C, -2, -1, -2);
  const hi = at(C, 10, 2, 2);
  await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await fill(at(lo, -1, -1, -1), at(hi, 1, 1, 1), "minecraft:air");
  await fill(lo, hi, "minecraft:stone");
  await fill(C, at(C, 8, 1, 0), "minecraft:air");
  await fill(at(C, 2, 1, 0), at(C, 6, 1, 0), "minecraft:oak_slab[type=top]");
  return { lo, hi, goal: at(C, 8, 0, 0), start: { x: C.x + 0.5, y: C.y, z: C.z + 0.5 } };
}

async function clear(site: { lo: P; hi: P }): Promise<void> {
  await fill(at(site.lo, -1, -1, -1), at(site.hi, 1, 1, 1), "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${site.lo.x} ${site.lo.z} ${site.hi.x} ${site.hi.z}`).catch(() => undefined);
}

/** The bot set at `start` (told again every 3 s until the client has it there, on the ground). */
async function setDown(start: P): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => Math.abs(bot.entity.position.x - start.x) < 0.05 && Math.abs(bot.entity.position.z - start.z) < 0.05 && Math.abs(bot.entity.position.y - start.y) < 0.05 && bot.entity.onGround;
  for (let i = 0; i < 10 && !there(); i++) {
    await h.run(`tp ${bot.username} ${start.x} ${start.y} ${start.z} 90 0`);
    for (let k = 0; k < 12 && !there(); k++) await sleep(250);
  }
  const p = bot.entity.position;
  assert.ok(there(), `the bot set down: at ${r2(p.x)} ${r2(p.y)} ${r2(p.z)}, on the ground ${bot.entity.onGround}`);
}

interface Walked {
  status: string;
  error: string;
  at: P;
  height: number;
  eyes: number;
  /** The server's position packets on the way (a set-back is one). */
  setBacks: number;
  /** The bot's height was the crouch's (1.5) at some tick of the way. */
  crouched: boolean;
  /** The reflexes that began on the way (free_head would be one: a crouch's eyes taken for a standing body's). */
  reflexes: string[];
}

/** The site built, the bot set down, the box guarded, goTo to the goal: what came of it. */
async function walkOut(build: () => Promise<{ lo: P; hi: P; goal: P; start: P }>): Promise<Walked> {
  const site = await build();
  keepClear(OWNER, [{ name: "crouch1 test building", min: { x: site.lo.x, z: site.lo.z }, max: { x: site.hi.x, z: site.hi.z }, guard: { minY: site.lo.y, maxY: site.hi.y } }]);
  // The site is far from the arena: its chunks reach the client once the bot is there.
  await setDown(site.start);
  const feet = { x: Math.floor(site.start.x), y: Math.floor(site.start.y), z: Math.floor(site.start.z) };
  const goalCell = { x: site.goal.x, y: site.goal.y, z: site.goal.z };
  await eventually(() => h.nameAt(feet) !== undefined && h.nameAt(feet) !== "stone" && h.nameAt(goalCell) === "air", "the site at the client", 15000);
  const bot = arena.bot;
  let setBacks = 0;
  const onPosition = (): void => void setBacks++;
  const client = (bot as unknown as { _client: { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } })._client;
  client.on("position", onPosition);
  let crouched = false;
  const watch = setInterval(() => {
    if ((bot.entity as { height?: number }).height === 1.5) crouched = true;
  }, 50);
  try {
    const g = site.goal;
    const r = await arena.body.runProgram(`await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{timeoutMs:30000}); return mc.observe().position;`, { timeoutMs: 45000 });
    await sleep(500);
    const e = bot.entity as { position: P; height?: number; eyeHeight?: number };
    const reflexes = r.events.flatMap((ev) => (ev.type === "reflex" ? [ev.name] : []));
    const error = r.error ? `${r.error.code ?? ""} ${r.error.message ?? ""}`.trim().slice(0, 300) : "";
    return { status: r.status, error, at: { x: r2(e.position.x), y: r2(e.position.y), z: r2(e.position.z) }, height: e.height ?? 0, eyes: e.eyeHeight ?? 0, setBacks, crouched, reflexes };
  } finally {
    clearInterval(watch);
    client.removeListener("position", onPosition);
    keepClear(OWNER, []);
    await clear(site);
  }
}

before(async () => {
  arena = await openArena("CrouchBot");
});

after(async () => {
  crouchKnobs.on = true;
  keepClear(OWNER, []);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

// The reflexes stay on: a crouch's eyes under a slab must not read as a head in a block (suffocation.ts, free_head).
beforeEach(async () => {
  crouchKnobs.on = true;
  await arena.reset();
});

describe("crouch1: through a gap only a crouching body fits", () => {
  test("hole: Toby's slab under the marketplace's planks: on, out crouching off the slab's edge; off (the line), no path", { timeout: 180000 }, async (t) => {
    const on = await walkOut(buildHole);
    t.diagnostic(`ON: ${JSON.stringify(on)}`);
    crouchKnobs.on = false;
    await arena.reset();
    const off = await walkOut(buildHole);
    t.diagnostic(`OFF: ${JSON.stringify(off)}`);
    assert.equal(on.status, "ok", `out: ${on.error}`);
    // mc.goTo ends within a block of its goal.
    assert.ok(Math.abs(on.at.x - (S.x - 5 + 0.5)) <= 1.01 && Math.abs(on.at.y - (S.y - 1)) < 0.01, `at the way's end: ${JSON.stringify(on.at)}`);
    assert.ok(on.crouched, "crouched on the way");
    assert.equal(on.height, 1.8, "standing again");
    assert.equal(on.eyes, 1.62);
    assert.equal(on.setBacks, 0, "no set-back by the server");
    assert.deepEqual(on.reflexes, [], "no reflex on the way");
    assert.equal(off.status, "error");
    assert.match(off.error, /unreachable|no path/);
    assert.ok(Math.abs(off.at.y - (S.y + 0.5)) < 0.01, `the line still on the slab: ${JSON.stringify(off.at)}`);
  });

  test("corridor: five cells under top slabs (room 1.5): on, through crouching; off (the line), no path", { timeout: 180000 }, async (t) => {
    const on = await walkOut(buildCorridor);
    t.diagnostic(`ON: ${JSON.stringify(on)}`);
    crouchKnobs.on = false;
    await arena.reset();
    const off = await walkOut(buildCorridor);
    t.diagnostic(`OFF: ${JSON.stringify(off)}`);
    assert.equal(on.status, "ok", `through: ${on.error}`);
    assert.ok(Math.abs(on.at.x - (C.x + 8.5)) <= 1.01, `at the far end: ${JSON.stringify(on.at)}`);
    assert.ok(on.crouched, "crouched on the way");
    assert.equal(on.height, 1.8, "standing again");
    assert.equal(on.setBacks, 0, "no set-back by the server");
    assert.deepEqual(on.reflexes, [], "no reflex on the way");
    assert.equal(off.status, "error");
    assert.match(off.error, /unreachable|no path/);
  });
});
