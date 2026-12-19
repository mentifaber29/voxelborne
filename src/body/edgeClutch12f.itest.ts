// Round 12f (docs/phases/12f.md), server test of the water clutch on a landing at a step's very edge (g3d-fix-2's
// death: thrown 44 by the dragon's takeoff, 26 down onto the edge of a step of end stone, a full water bucket, no catch
// tried; "doomed to fall by Ender Dragon"). In the End's fall lab (testing/falls.ts END): a step of end stone one up over
// the pad's west half, the bot set into the air over its west side with the death's speed at tick 74 of its fall
// record (0.4 a tick east, falling), its start found with the bot's own physics (fallBreak.ts predictFallFrom) so that
// the plain fall lands on the step's top with the box past its edge in the landing tick (no block under the box). The
// fall as the game counts it, health boosted to 40 so that the line's 23 do not kill. A control: the same flight 0.3
// west, landing well on the step. The file imports nothing of round 12f: it runs on the line's tree as well.
//
// EDGE12F_REPS (3), EDGE12F_HEIGHTS ("25,15"): the reps per height and the heights over the step's top.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { predictFallFrom } from "./fallBreak";
import { openArena, type Arena } from "./testing/arena";
import { END, PAD, ensureIn, fillIn, inDim, kit, landing, prepareSite, releaseSites, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const site = END;
const REPS = Number(process.env.EDGE12F_REPS ?? 3);
const HEIGHTS = (process.env.EDGE12F_HEIGHTS ?? "25,15").split(",").map(Number);
/** The step: end stone over the pad's west half (x up to site.x), its top one over the pad's. */
const STEP_TOP = site.top + 1;
const SPEED = new Vec3(0.4, -0.3, 0);

before(async () => {
  arena = await openArena("EdgeTestBot");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await releaseSites();
  await arena?.close();
});

interface EdgeRun {
  label: string;
  height: number;
  start: { x: number; y: number; z: number };
  /** The plain fall as the bot's physics has it: where it lands, and whether a block is under the box there. */
  plain: { x: number; y: number; support: string | null };
  healthBefore: number;
  lowest: number;
  died: boolean;
  /** The fall reflex's own account, if it took the fall. */
  report: string | null;
  placed: boolean;
  landedAt: { x: number; y: number; z: number };
}

async function edgeDrop(label: string, height: number, shift: number): Promise<EdgeRun> {
  const bot = arena.bot;
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await prepareSite(site);
  await ensureIn(site);
  await inDim(site.dim, `kill @e[type=!minecraft:player,x=${site.x - PAD - 2},y=${site.top - 3},z=${site.z - PAD - 2},dx=${2 * PAD + 4},dy=${height + 40},dz=${2 * PAD + 4}]`);
  await fillIn(site.dim, { x: site.x - PAD, y: site.top, z: site.z - PAD }, { x: site.x, y: site.top, z: site.z + PAD }, "minecraft:end_stone");
  await inDim(site.dim, `tp {bot} ${site.x + 3.5} ${site.top} ${site.z + 0.5}`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.y - site.top) < 0.1, "on the pad", 15000);
  await arena.cmd("time set day");
  await kit("hotbar", ["iron_sword"]);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:health_boost 120 4 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 39.5 && bot.food >= 20, "health 40 and full food", 10000);
  // The start: over the step's west part, the death's speed, x moved in thousandths until the plain fall lands on the
  // step's top with no block under the box (the edge case); `shift` west of that for the control.
  const y = STEP_TOP + height;
  const z = site.z + 0.5;
  let start: Vec3 | null = null;
  for (let i = 0; i < 4000 && !start; i++) {
    const p = new Vec3(site.x - 4 + i / 1000, y, z);
    const f = predictFallFrom(bot, p, SPEED);
    if (f.outcome === "ground" && !f.support && Math.abs(f.feet.y - STEP_TOP) < 1e-6) start = p;
  }
  assert.ok(start, "a start whose plain fall leaves the step's edge in its landing tick");
  start = start.offset(-shift, 0, 0);
  const plainFall = predictFallFrom(bot, start, SPEED);
  arena.body.reflexes.start();
  const reportsBefore = arena.body.reflexes.fall.reportsTotal;
  const healthBefore = bot.health;
  let lowest = healthBefore;
  let died = false;
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  // The speed set as the teleport arrives, before the next physics tick moves the body.
  const from = start;
  const onForced = (): void => {
    if (Math.abs(bot.entity.position.x - from.x) < 0.01 && Math.abs(bot.entity.position.y - from.y) < 0.01) bot.entity.velocity.set(SPEED.x, SPEED.y, SPEED.z);
  };
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("forcedMove", onForced);
  try {
    await inDim(site.dim, `tp {bot} ${from.x} ${from.y} ${from.z}`);
    await eventually(() => !bot.entity.onGround && bot.entity.position.y > STEP_TOP + height - 3, "in the air", 10000);
    await eventually(() => bot.health <= 0 || bot.entity.position.y < STEP_TOP + 0.5, "down", 15000).catch(() => undefined);
    await landing();
    await sleep(1200);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("forcedMove", onForced);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const report = arena.body.reflexes.fall.reportsTotal > reportsBefore ? arena.body.reflexes.fall.reports[arena.body.reflexes.fall.reports.length - 1] : null;
  const p = bot.entity.position;
  const run: EdgeRun = {
    label,
    height,
    start: { x: Math.round(from.x * 1000) / 1000, y: from.y, z: from.z },
    plain: { x: Math.round(plainFall.feet.x * 1000) / 1000, y: plainFall.feet.y, support: plainFall.support ? `${plainFall.support.name} ${plainFall.support.position}` : null },
    healthBefore: Math.round(healthBefore * 10) / 10,
    lowest: died ? 0 : Math.round(lowest * 10) / 10,
    died,
    report: report?.detail ?? null,
    placed: report?.placed ?? false,
    landedAt: { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, z: Math.round(p.z * 100) / 100 }
  };
  console.log(`EDGE12F ${JSON.stringify(run)}`);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  // The water the reflex left, and the step, gone for the next drop.
  await fillIn(site.dim, { x: site.x - PAD, y: site.top, z: site.z - PAD }, { x: site.x + PAD, y: site.top + 3, z: site.z + PAD }, "minecraft:air");
  return run;
}

test(`12f: thrown onto a step's very edge (the box past it in the landing tick), ${REPS} reps from ${HEIGHTS.join(" and ")} over the step: the clutch catches it`, async (t) => {
  const runs: EdgeRun[] = [];
  for (let i = 0; i < REPS; i++) for (const h of HEIGHTS) runs.push(await edgeDrop(`edge ${h} #${i + 1}`, h, 0));
  const summary = { n: runs.length, caught: runs.filter((r) => r.placed && r.lowest >= r.healthBefore - 0.01).length, hurt: runs.filter((r) => r.lowest < r.healthBefore - 0.01).map((r) => Math.round((r.healthBefore - r.lowest) * 10) / 10), died: runs.filter((r) => r.died).length, tried: runs.filter((r) => r.report !== null).length };
  console.log(`EDGE12F_SUMMARY edge ${JSON.stringify(summary)}`);
  t.diagnostic(JSON.stringify(summary));
  assert.equal(summary.died, 0);
  assert.equal(summary.caught, runs.length, JSON.stringify(runs.map((r) => ({ label: r.label, lost: r.healthBefore - r.lowest, report: r.report }))));
});

test("12f control: the same flight 0.3 west, landing well on the step: caught on both trees", async (t) => {
  const runs: EdgeRun[] = [];
  for (const h of HEIGHTS) runs.push(await edgeDrop(`control ${h}`, h, 0.3));
  const summary = { n: runs.length, caught: runs.filter((r) => r.placed && r.lowest >= r.healthBefore - 0.01).length, died: runs.filter((r) => r.died).length };
  console.log(`EDGE12F_SUMMARY control ${JSON.stringify(summary)}`);
  t.diagnostic(JSON.stringify(summary));
  assert.equal(summary.caught, runs.length);
});
