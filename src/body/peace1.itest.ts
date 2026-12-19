// Round peace1 on the server (peace.ts, docs/phases/peace1.md): on peaceful the body digs no early pocket at night and cooks no
// food. Toby's settlement run of 2026-12-15 (pool server 2, peaceful) dug under the sand at night at 659.9 s ("at night at the
// surface with nothing ...", 9l's early pocket). Each case runs with the knob on (the round) and off (the line), on the same
// server, the difficulty set to peaceful by command and put back to easy after.
//  1. "pocket": a field of sand 4 over sandstone 8 in the sky (9l's desert, desertNight9l.itest.ts), the bot bare on it, deep
//     night (14,000), no mob: the knob on, no dig_in within WAIT_MS; off, 9l's pocket.
//  2. "cook": in the arena by day, a furnace, coal and 4 raw beef carried, a wait of 35 s (the watcher sets a load up in a wait,
//     cookWhile.itest.ts): the knob on, no load set up and the beef raw; off, a load set up.
//
// Run with: npm run test:file -- src/body/peace1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { difficultyOf } from "./difficulty";
import { inventoryCount } from "./items";
import { peaceKnobs } from "./peace";
import * as respawnNight from "./respawnNight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const WAIT_MS = Number(process.env.PEACE1_WAIT_MS ?? 25000);
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The field's origin (the ground's top at N.y - 1): x and z -FIELD..FIELD. Away from 9l's field. */
const N = { x: 7900, y: 170, z: 8900 };
const FIELD = 12;
const DEPTH = 13;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });

async function fill(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

async function sandField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -DEPTH - 1, -F);
  const b = nat(F, 8, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await fill(a, b, "minecraft:air");
  await fill(nat(-F, -DEPTH - 1, -F), nat(F, -DEPTH - 1, F), "minecraft:stone");
  await fill(nat(-FIELD, -4, -FIELD), nat(FIELD, -1, FIELD), "minecraft:sand");
  await fill(nat(-FIELD, -12, -FIELD), nat(FIELD, -5, FIELD), "minecraft:sandstone");
  await fill(nat(-FIELD, -DEPTH, -FIELD), nat(FIELD, -DEPTH, FIELD), "minecraft:stone");
  for (const [lo, hi] of [
    [nat(-F, -DEPTH, -F), nat(-F, 6, F)],
    [nat(F, -DEPTH, -F), nat(F, 6, F)],
    [nat(-F, -DEPTH, -F), nat(F, 6, -F)],
    [nat(-F, -DEPTH, F), nat(F, 6, F)]
  ]) await fill(lo, hi, "minecraft:barrier");
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -DEPTH - 1, -F);
  const b = nat(F, 8, F);
  await fill(a, b, "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

async function difficulty(name: string): Promise<void> {
  await h.run(`difficulty ${name}`);
  await eventually(() => difficultyOf(arena.bot) === name, `the client told ${name}`, 5000);
}

/** The reactions begun while `during` runs, and the reflexes stopped after. */
async function reactions(during: () => Promise<void>): Promise<string[]> {
  const bot = arena.bot;
  const t0 = Date.now();
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => void started.push(`${r1((Date.now() - t0) / 1000)} ${data.name}: ${data.why.slice(0, 160)}`);
  bot.on("reaction_start" as never, onStart as never);
  arena.body.reflexes.start();
  try {
    await during();
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("reaction_start" as never, onStart as never);
  }
  return started;
}

/** The bare bot on the sand at deep night: the reactions begun within WAIT_MS. */
async function bareNight(): Promise<string[]> {
  const bot = arena.bot;
  await h.run(`clear ${bot.username}`);
  await sandField();
  const start = nat(0, 0, 0);
  // Told again every 3 s: after the arena's reset the first one was not taken up once (the client far off, its chunks out).
  const there = (): boolean => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.z - (start.z + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround;
  for (let i = 0; i < 10 && !there(); i++) {
    await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
    for (let k = 0; k < 12 && !there(); k++) await sleep(250);
  }
  const p = bot.entity.position;
  assert.ok(there(), `the bot on the field: at ${r1(p.x)} ${r1(p.y)} ${r1(p.z)}, on the ground ${bot.entity.onGround}, the block under ${h.nameAt(nat(0, -1, 0))}`);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === "sand" && h.nameAt(nat(0, -6, 0)) === "sandstone", "the field at the client", 15000);
  await arena.cmd("weather clear");
  await arena.cmd("time set 14000");
  await eventually(() => Math.abs(bot.time.timeOfDay - 14000) < 200, "the time at the client", 5000);
  forgetCaution(bot);
  (respawnNight as unknown as { forgetShelters?: (b: object) => void }).forgetShelters?.(bot);
  const reflexes = arena.body.reflexes as unknown as { digInQuietUntil?: number; earlyPocketAt?: number };
  reflexes.digInQuietUntil = 0;
  reflexes.earlyPocketAt = 0;
  respawnNight.noteRespawn(bot, null);
  return reactions(async () => {
    const t0 = Date.now();
    while (Date.now() - t0 < WAIT_MS) await sleep(250);
  });
}

/** By day, a furnace, coal and 4 raw beef carried, a wait of 35 s (the wait itself cooks: no reaction): the beef still raw after. */
async function cookInWait(): Promise<{ started: string[]; raw: number; status: string }> {
  forgetCooking(arena.bot);
  await arena.cmd("time set 1000");
  for (const [item, n] of [["furnace", 1], ["coal", 2], ["beef", 4]] as const) await h.give(item, n);
  let status = "";
  const started = await reactions(async () => {
    const r = await arena.body.runProgram("await mc.wait(35000);", { timeoutMs: 45000 });
    status = r.status;
  });
  return { started, raw: inventoryCount(arena.bot, "beef"), status };
}

before(async () => {
  arena = await openArena("PeaceBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  peaceKnobs.quiet = true;
  await clearField().catch(() => undefined);
  await h.run("difficulty easy").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  peaceKnobs.quiet = true;
  await arena.reset();
  await difficulty("peaceful");
});

describe("peace1: no food and no hole instincts on peaceful", () => {
  test("pocket: a bare bot on sand at deep night with no mob: the knob on, no dig_in; off (the line), 9l's pocket", { timeout: 180000 }, async (t) => {
    const on = await bareNight();
    t.diagnostic(`ON (${on.length}): ${on.join(" | ")}`);
    peaceKnobs.quiet = false;
    await arena.reset();
    const off = await bareNight();
    t.diagnostic(`OFF (${off.length}): ${off.join(" | ")}`);
    assert.ok(!on.some((s) => / dig_in: /.test(s)), `no dig-in on peaceful: ${on.join(" | ")}`);
    assert.ok(off.some((s) => / dig_in: at night at the surface with nothing/.test(s)), `the line digs 9l's pocket: ${off.join(" | ")}`);
  });

  test("cook: a furnace, coal and 4 raw beef carried by day, a wait: the knob on, the beef left raw; off (the line), a load set up", { timeout: 180000 }, async (t) => {
    const on = await cookInWait();
    t.diagnostic(`ON: ${JSON.stringify(on)}`);
    peaceKnobs.quiet = false;
    await arena.reset();
    forgetCooking(arena.bot);
    const off = await cookInWait();
    t.diagnostic(`OFF: ${JSON.stringify(off)}`);
    assert.equal(on.status, "ok");
    assert.ok(!on.started.some((s) => / cook: /.test(s)), `nothing cooked on peaceful: ${on.started.join(" | ")}`);
    assert.equal(on.raw, 4, "the beef raw");
    assert.ok(off.started.some((s) => / cook: /.test(s)) || off.raw < 4, `the line cooks: ${JSON.stringify(off)}`);
  });
});
