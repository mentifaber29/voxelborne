// sea1 (docs/phases/sea1.md; seaStart.ts, seaHole.ts): mc.findStronghold from the surface over a start's column under open sea.
// tobycm12's run 92 had its start's column (-1596, -156) under water from y 48 to 62 on a gravel bed at 47, no land within 160,
// and the search's stair stopped 4 times at each of the start's four spots ("every direction is blocked here: ... water"). Here a
// sea of the case's heights is built in the tests' world, 24 round the column within barrier walls (no dry stand within old5b's
// 16): stone up to 46, gravel at 47, water 48 to 62, air over it; and a room of stone bricks under the column, its top at y 36
// (the stronghold's stand-in). The case's kit (3 oak doors, 128 cobblestone, 2 stone pickaxes, 6 planks, 5 logs, a crafting
// table, iron armour, a shield, food, 12 eyes), the vanilla profile, the reflexes on; the bot in the water at the surface 1 off
// the column, the point preset by the lines (confirmed). Then mc.findStronghold programs until a stronghold block is seen or
// the cap.
//   line: seaStartKnobs.on off (the stair at the column, as in the case);
//   fix: on (the door on the bed, the hole from its air, its roof, the tunnel down the column, the scan);
//   nodoor: on, no door carried (the owner's: a crafting table set on the bed, a door made at it).
// Printed as `SEA1 ...` lines; asserted: the fix and nodoor see the room alive, the line does not.
// SEA1_ARMS (default "line,fix,nodoor"), SEA1_REPS (1), SEA1_CAP (minutes, default 4), SEA1_LOG=<file>.
// Run: npm run test:file -- src/body/seaStartSea1.itest.ts
import assert from "node:assert/strict";
import type { EventEmitter } from "node:events";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { seaStartKnobs } from "./seaStart";
import { forgetStronghold, presetStrongholdPoint, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type Arm = "line" | "fix" | "nodoor";
const ARMS = (process.env.SEA1_ARMS ?? "line,fix,nodoor").split(",").map((s) => s.trim()) as Arm[];
const REPS = Number(process.env.SEA1_REPS ?? 1);
const CAP_MIN = Number(process.env.SEA1_CAP ?? 4);
const LOG = process.env.SEA1_LOG;

/** The start's middle column; the point's corner 4 north-west of it (startColumn). */
const COL = { x: 12404, z: 12404 };
const CORNER = { x: COL.x - 4, z: COL.z - 4 };
const R = 24;
const BED = 47;
const TOP = 62;
const ROOM = { y0: 28, y1: 36 };
const KIT: Array<[string, number]> = [
  ["stone_pickaxe", 2],
  ["stone_sword", 1],
  ["shield", 1],
  ["cobblestone", 128],
  ["oak_planks", 6],
  ["oak_log", 5],
  ["crafting_table", 1],
  ["water_bucket", 1],
  ["cooked_porkchop", 32],
  ["ender_eye", 12]
];

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const fmt = (p: { x: number; y: number; z: number }): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;

function say(t: { diagnostic(s: string): void }, line: string): void {
  t.diagnostic(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

/** A fill in slabs of x, under the server's 32768 a fill. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const step = Math.max(1, Math.floor(32000 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += step) {
    const out = await ow(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + step - 1)} ${y1} ${z1} minecraft:${block}`);
    if (!/Successfully|No blocks/.test(out)) throw new Error(`fill: ${out}`);
  }
}

/** The sea, its bed and the room built anew (what a rep dug and set is gone). */
async function build(): Promise<void> {
  const [x0, x1, z0, z1] = [COL.x - R, COL.x + R, COL.z - R, COL.z + R];
  await fill(x0 - 1, 18, z0 - 1, x1 + 1, 110, z1 + 1, "barrier outline");
  await fill(x0, 19, z0, x1, BED - 1, z1, "stone");
  await fill(x0, BED, z0, x1, BED, z1, "gravel");
  await fill(x0, BED + 1, z0, x1, TOP, z1, "water");
  await fill(x0, TOP + 1, z0, x1, 109, z1, "air");
  await fill(COL.x - 4, ROOM.y0, COL.z - 4, COL.x + 4, ROOM.y1, COL.z + 4, "stone_bricks hollow");
}

before(async () => {
  arena = await openArena("Sea1Bot");
  setPerception(arena.bot, VANILLA);
  await ow(`forceload add ${COL.x - R - 1} ${COL.z - R - 1} ${COL.x + R + 1} ${COL.z + R + 1}`);
});

after(async () => {
  arena?.body.reflexes.stop();
  seaStartKnobs.on = true;
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`forceload remove ${COL.x - R - 1} ${COL.z - R - 1} ${COL.x + R + 1} ${COL.z + R + 1}`).catch(() => undefined);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function rep(t: { diagnostic(s: string): void }, arm: Arm, n: number): Promise<{ seen: boolean; died: boolean; seconds: number; leastAir: number; healthLost: number }> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  arena.body.interrupt("sea1 drill: the next rep");
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 30000);
  seaStartKnobs.on = arm !== "line";
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp ${bot.username} ${COL.x + 1.5} ${TOP + 4} ${COL.z + 0.5}`);
  await sleep(1500);
  await build();
  await ow("time set day");
  await ow("weather clear");
  for (const type of ["item", "drowned", "oak_boat", "experience_orb"]) await ow(`kill @e[type=minecraft:${type},x=${COL.x},y=50,z=${COL.z},distance=..60]`);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  for (const [item, count] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  if (arm !== "nodoor") await arena.cmd("give {bot} minecraft:oak_door 3");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("gamemode survival {bot}");
  await ow(`tp ${bot.username} ${COL.x + 1.5} ${TOP} ${COL.z + 0.5}`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(1500);
  forgetStronghold(bot);
  forgetStrongholdSightings(bot);
  presetStrongholdPoint(bot, CORNER, "the lines", 2);
  const lines: string[] = [];
  const t0 = Date.now();
  const onLine = (l: string): void => {
    lines.push(l);
    if (LOG) fs.appendFileSync(LOG, `  step ${arm} #${n} ${r1((Date.now() - t0) / 1000)} s: ${l}\n`);
  };
  (bot as unknown as EventEmitter).on("stronghold_search", onLine);
  let leastAir = 20;
  const health = bot.health;
  let leastHealth = health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.on("death", onDeath);
  const sampler = setInterval(() => {
    leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
    leastHealth = Math.min(leastHealth, bot.health);
  }, 200);
  arena.body.reflexes.start();
  const capMs = CAP_MIN * 60_000;
  let last = "";
  let programs = 0;
  try {
    while (Date.now() - t0 < capMs && !died) {
      const left = Math.max(20, Math.min(540, Math.floor((capMs - (Date.now() - t0)) / 1000)));
      const seenTimer = setInterval(() => {
        if (strongholdTimes(bot)?.firstBlockMs !== undefined) arena.body.interrupt("sea1 drill: a stronghold block seen");
      }, 500);
      await arena.body.reflexes.settled();
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 60) * 1000 });
      clearInterval(seenTimer);
      programs++;
      const v = (r.value !== null && typeof r.value === "object" ? r.value : {}) as { stoppedBecause?: string; stage?: string; found?: boolean };
      last = r.status === "ok" ? `${v.stage ?? "-"}: ${v.stoppedBecause ?? JSON.stringify(r.value ?? null).slice(0, 200)}` : `${r.status} ${JSON.stringify(r.error ?? "").slice(0, 300)}`;
      if (LOG) fs.appendFileSync(LOG, `  program ${arm} #${n} ${programs} ${r1((Date.now() - t0) / 1000)} s at ${fmt(bot.entity.position)}: ${last.slice(0, 400)}\n`);
      if (strongholdTimes(bot)?.firstBlockMs !== undefined || r.death) break;
      if (r.status === "ok" && v.stoppedBecause && v.stoppedBecause !== "time") break;
      // The line's search gives up at once and again (the case's call returned after its four spots): three calls are its answer.
      if (arm === "line" && programs >= 3) break;
      if (r.status === "error" && !/aborted|interrupted/.test(JSON.stringify(r.error ?? ""))) break;
    }
  } finally {
    clearInterval(sampler);
    arena.body.reflexes.stop();
    bot.removeListener("death", onDeath);
    (bot as unknown as EventEmitter).removeListener("stronghold_search", onLine);
  }
  const seconds = r1((Date.now() - t0) / 1000);
  const times = strongholdTimes(bot);
  const seen = times?.firstBlockMs !== undefined;
  const feet = bot.entity.position;
  const wet = holdsWater(bot.blockAt(feet.offset(0, 1.62, 0).floored()));
  const healthLost = r1(health - leastHealth);
  say(
    t,
    `SEA1 ${arm} #${n}: ${seen ? `a stronghold block seen after ${r1(times!.firstBlockMs! / 1000)} s` : "no stronghold block"} (${seconds} s, ${programs} programs, last: ${last.slice(0, 300)}); at ${fmt(feet)}${wet ? " (eyes in water)" : ""}; least air ${leastAir}, health lost ${healthLost}${died ? ", died" : ""}; doors ${bot.inventory.items().filter((i) => i.name === "oak_door").reduce((k, i) => k + i.count, 0)}`
  );
  say(t, `SEA1 ${arm} #${n} steps: ${lines.slice(0, 14).join(" | ").slice(0, 3000)}`);
  return { seen, died, seconds, leastAir, healthLost };
}

test("sea1: the search's way down at a start's column under open sea, line and fix", { timeout: 4 * 3600_000 }, async (t) => {
  await arena.cmd("difficulty easy");
  const rows: Record<string, Array<Awaited<ReturnType<typeof rep>>>> = {};
  for (let n = 1; n <= REPS; n++) {
    for (const arm of ARMS) (rows[arm] ??= []).push(await rep(t, arm, n));
  }
  for (const [arm, rs] of Object.entries(rows)) say(t, `SEA1 sum ${arm}: ${rs.length} reps, seen ${rs.filter((r) => r.seen).length}, died ${rs.filter((r) => r.died).length}, seconds ${rs.map((r) => r.seconds).join(", ")}, least air ${rs.map((r) => r.leastAir).join(", ")}`);
  for (const arm of ["fix", "nodoor"] as const) for (const r of rows[arm] ?? []) assert.ok(r.seen && !r.died, `${arm}: the room seen, alive`);
  for (const r of rows.line ?? []) assert.ok(!r.seen, "line: no way down at the column under the sea (the case)");
});
