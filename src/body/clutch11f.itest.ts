// Round 11f (docs/phases/11f.md), server tests of the water clutch: g3few-s2's planned drop of 17 from a pillar top
// onto end stone with an enderman standing on the landing block. On the line the gaze guard turned the bucket's use off
// the enderman's eyes, the water went a block aside, the bot landed on end stone (20 -> 6) and nothing was taken up.
// Built in the End's fall lab (testing/falls.ts END): an end stone pad, a 3 by 3 obsidian column on it, the bot on the
// column's east edge, the drop east as goTo's and the breath reflex's planned drops take it (drops.ts takeDrop).
//
// CLUTCH11F_N=10 runs the counted series (17 and 32, with the enderman) instead of the few drops of the tests, each
// drop one line "CLUTCH11F {...}"; the same file runs on the line's tree for the A/B (its reflex has no switch, the
// line's guard turns the use there).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { findDrops, takeDrop } from "./drops";
import type { FallReport } from "./fallBreak";
import { gazeReport } from "./gaze";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { END, PAD, ensureIn, fillIn, inDim, kit, prepareSite, releaseSites, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

before(async () => {
  arena = await openArena("ClutchTestBot");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await releaseSites();
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
});

interface ColumnDrop {
  height: number;
  /** A calm enderman (no AI, so it stays) on the landing the drop is predicted to make. */
  enderman: boolean;
  /** The reflex's bucket as aimed (the fix); false: turned by the guard as on the line. */
  asAimed?: boolean;
  /** The drop is the breath reflex's way out of a cloud on the column's top, not a program's. */
  breath?: boolean;
}

interface DropRun {
  label: string;
  height: number;
  lost: number;
  died: boolean;
  bucketAfter: string;
  report: FallReport | null;
  /** The water source cells left on the pad after it. */
  waterLeft: number;
  enderman: string;
  /** The gaze guard over the drop: looks turned (by caller) and uses kept as aimed (11f; none on the line). */
  gaze: { turned: number; keptAsAimed: number; byCaller: Record<string, number> };
  /** The last ticks of the fall as the client had them, ms from the drop's start: "ms y" per tick, the use, the slot, the water, health. */
  timeline: string[];
  ms: number;
}

/**
 * Where the bot really lands off the column, by height: a drop without the enderman first (the walk off the edge goes
 * further than findDrops's step at a walk predicts: g3few-s2's enderman stood where the bot came down).
 */
const landings = new Map<number, { x: number; z: number }>();

const site = END;
const PAD_BLOCK = "minecraft:end_stone";

async function clearLab(height: number): Promise<void> {
  await inDim(site.dim, `kill @e[type=!minecraft:player,x=${site.x - PAD - 2},y=${site.top - 3},z=${site.z - PAD - 2},dx=${2 * PAD + 4},dy=${height + 12},dz=${2 * PAD + 4}]`);
  await fillIn(site.dim, { x: site.x - PAD, y: site.top - 1, z: site.z - PAD }, { x: site.x + PAD, y: site.top - 1, z: site.z + PAD }, PAD_BLOCK);
  await fillIn(site.dim, { x: site.x - PAD, y: site.top, z: site.z - PAD }, { x: site.x + PAD, y: site.top + Math.min(height + 6, 30), z: site.z + PAD }, "minecraft:air");
  if (height + 6 > 30) await fillIn(site.dim, { x: site.x - PAD, y: site.top + 31, z: site.z - PAD }, { x: site.x + PAD, y: site.top + height + 6, z: site.z + PAD }, "minecraft:air");
}

/** The column, the bot on its east edge, the drop east (an enderman on its landing), and what came of it. */
async function columnDrop(label: string, c: ColumnDrop): Promise<DropRun> {
  const bot = arena.bot;
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await prepareSite(site);
  await ensureIn(site);
  await clearLab(c.height);
  // A 3 by 3 obsidian column on the pad's west part, its top `height` over the pad.
  const top = site.top + c.height;
  await fillIn(site.dim, { x: site.x - 4, y: site.top, z: site.z - 1 }, { x: site.x - 2, y: top - 1, z: site.z + 1 }, "minecraft:obsidian");
  await arena.cmd("time set day");
  await inDim(site.dim, `tp {bot} ${site.x - 1.5} ${top} ${site.z + 0.5} -90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.y - top) < 0.1, "on the column", 15000);
  await kit("hotbar", ["iron_sword", "cobblestone"]);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food");
  const fall = arena.body.reflexes.fall as unknown as { bucketAsAimed?: boolean };
  fall.bucketAsAimed = c.asAimed ?? true;
  arena.body.reflexes.start();
  const drop = findDrops(bot, () => 0).find((d) => d.dir.x === 1);
  assert.ok(drop, "a drop east off the column");
  let enderman = "none";
  if (c.enderman) {
    const f = landings.get(c.height) ?? drop.prediction.feet;
    await inDim(site.dim, `summon minecraft:enderman ${f.x.toFixed(2)} ${site.top} ${f.z.toFixed(2)} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "enderman"), "the enderman at the client", 5000);
    const e = Object.values(bot.entities).find((x) => x.name === "enderman")!;
    enderman = `(${e.position.x.toFixed(2)}, ${e.position.y.toFixed(2)}, ${e.position.z.toFixed(2)}) on the landing (${f.x.toFixed(2)}, ${f.z.toFixed(2)}, ${landings.has(c.height) ? "measured" : "predicted"})`;
  }
  const gazeBefore = gazeReport(bot);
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
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  const t0 = Date.now();
  // The timeline of the fall's end, as the client has it (11f: three of ten at 32 found no water).
  const timeline: string[] = [];
  const at = (): number => Date.now() - t0;
  const onTick = (): void => {
    if (bot.entity.position.y < top - 0.5) timeline.push(`${at()} y${bot.entity.position.y.toFixed(2)}${bot.entity.onGround ? " g" : ""}`);
  };
  // Every packet as it goes to the socket (after the guard's and the presenter's rewrites), the fall's end only.
  const serializer = (bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }) => void } }).serializer;
  const serialize = serializer.write;
  serializer.write = function (packet: { name: string; params: Record<string, unknown> }): void {
    const { name, params } = packet;
    if (bot.entity.position.y < top - 20 || name === "use_item") {
      if (name === "use_item") timeline.push(`${at()} >use_item ${JSON.stringify(params.rotation)}`);
      else if (name === "position" || name === "position_look" || name === "look" || name === "flying") timeline.push(`${at()} >${name}${typeof params.y === "number" ? ` y${(params.y as number).toFixed(2)}` : ""}${typeof params.pitch === "number" ? ` p${(params.pitch as number).toFixed(0)}` : ""} g${String((params.flags as { onGround?: unknown } | undefined)?.onGround ?? params.onGround)}`);
    }
    return serialize.call(this, packet);
  };
  const onPacket = (data: Record<string, unknown>, meta: { name: string }): void => {
    if (meta.name === "set_slot" || meta.name === "set_player_inventory") timeline.push(`${at()} <${meta.name} ${JSON.stringify(data).slice(0, 80)}`);
    if (meta.name === "block_change" || meta.name === "block_update") timeline.push(`${at()} <${meta.name} ${JSON.stringify(data).slice(0, 80)}`);
    if (meta.name === "acknowledge_player_digging" || meta.name === "block_changed_ack") timeline.push(`${at()} <${meta.name} ${JSON.stringify(data).slice(0, 40)}`);
  };
  const onHealthT = (): void => {
    timeline.push(`${at()} health ${bot.health.toFixed(1)}`);
  };
  bot.on("physicsTick", onTick);
  bot._client.on("packet", onPacket);
  bot.on("health", onHealthT);
  try {
    if (c.breath) {
      // The fire's cloud on the column's top: no walk out of it there, the drop is the breath reflex's way.
      await inDim(site.dim, `summon minecraft:area_effect_cloud ${site.x - 2.5} ${top} ${site.z + 0.5} {Radius:3.0f,Duration:400,RadiusPerTick:0.0f,WaitTime:0,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
      await eventually(() => bot.entity.position.y < top - 2, "off the column by the breath reflex", 15000);
    } else {
      await takeDrop(arena.body.context(), drop);
    }
    await eventually(() => bot.health <= 0 || (bot.entity.onGround && bot.entity.position.y < site.top + 1.5), "landed", 15000).catch(() => undefined);
    await arena.body.reflexes.settled();
    await sleep(800);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("packet", onPacket);
    bot.removeListener("health", onHealthT);
    serializer.write = serialize;
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    fall.bucketAsAimed = true;
  }
  const report = arena.body.reflexes.fall.reportsTotal > reportsBefore ? arena.body.reflexes.fall.reports[arena.body.reflexes.fall.reports.length - 1] : null;
  let waterLeft = 0;
  for (let x = site.x - PAD; x <= site.x + PAD; x++) {
    for (let z = site.z - PAD; z <= site.z + PAD; z++) {
      const b = bot.blockAt(new Vec3(x, site.top, z));
      if (b?.name === "water" && Number((b.getProperties() as { level?: unknown }).level ?? 0) === 0) waterLeft++;
    }
  }
  const bucketAfter = inventoryCount(bot, "water_bucket") > 0 ? "water_bucket" : inventoryCount(bot, "bucket") > 0 ? "bucket" : "none";
  const gazeAfter = gazeReport(bot);
  const byCaller: Record<string, number> = {};
  for (const [k, v] of Object.entries(gazeAfter.turned)) if (v - (gazeBefore.turned[k] ?? 0) > 0) byCaller[k] = v - (gazeBefore.turned[k] ?? 0);
  const gaze = { turned: Object.values(byCaller).reduce((a, b) => a + b, 0), keptAsAimed: (gazeAfter.keptAsAimed ?? 0) - (gazeBefore.keptAsAimed ?? 0), byCaller };
  if (!c.enderman && report && !died) landings.set(c.height, { x: report.landedAt.x, z: report.landedAt.z });
  const run: DropRun = { label, height: c.height, lost: Math.round((healthBefore - lowest) * 10) / 10, died, bucketAfter, report, waterLeft, enderman, gaze, timeline: timeline.slice(0, 120), ms: Date.now() - t0 };
  console.log(`CLUTCH11F ${JSON.stringify({ ...run, report: report ? { distance: report.distance, landedAt: report.landedAt, placed: report.placed, spilledAt: (report as { spilledAt?: unknown }).spilledAt ?? null, refilled: report.refilled, planned: report.planned, inReach: report.inReachTick, used: report.usedTick, landed: report.landedTick, detail: report.detail } : null })}`);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  await clearLab(c.height);
  return run;
}

const SERIES = Number(process.env.CLUTCH11F_N ?? 0);

if (SERIES > 0) {
  describe("the counted series (CLUTCH11F_N)", () => {
    const heights = (process.env.CLUTCH11F_HEIGHTS ?? "17,32").split(",").map(Number);
    const withEnderman = process.env.CLUTCH11F_ENDERMAN !== "0";
    for (const height of heights) {
      test(`${SERIES} planned drops of ${height} onto end stone ${withEnderman ? "with an enderman on the landing" : "(no enderman)"}`, async (t) => {
        const runs: DropRun[] = [];
        await columnDrop(`series ${height} calibration`, { height, enderman: false });
        for (let i = 0; i < SERIES; i++) runs.push(await columnDrop(`series ${height} #${i + 1}`, { height, enderman: withEnderman }));
        const caught = runs.filter((r) => r.lost < 0.01 && !r.died).length;
        const full = runs.filter((r) => r.bucketAfter === "water_bucket").length;
        const line = `CLUTCH11F_SUMMARY ${JSON.stringify({ height, enderman: withEnderman, n: runs.length, caught, died: runs.filter((r) => r.died).length, lost: runs.map((r) => r.lost), bucketFullAfter: full, waterLeft: runs.reduce((a, r) => a + r.waterLeft, 0) })}`;
        console.log(line);
        t.diagnostic(line);
      });
    }
  });
} else {
  describe("the water clutch at g3few-s2's drop (11f)", () => {
    test("17 with no enderman (a control, and where the bot really lands, for the enderman of the next tests): caught, the water back", async (t) => {
      const run = await columnDrop("control", { height: 17, enderman: false });
      const said = JSON.stringify({ ...run, report: run.report?.detail });
      t.diagnostic(said);
      assert.ok(run.report?.placed, said);
      assert.equal(run.lost, 0, said);
      assert.equal(run.bucketAfter, "water_bucket", said);
    });

    test("17 onto end stone from a column's top, an enderman on the landing: the water under the landing all the same, no damage, the water back in the bucket", async (t) => {
      for (let i = 0; i < 2; i++) {
        const run = await columnDrop(`enderman ${i + 1}`, { height: 17, enderman: true });
        const said = JSON.stringify({ ...run, report: run.report?.detail });
        t.diagnostic(said);
        assert.ok(run.report?.planned, said);
        assert.ok(run.report?.placed, said);
        assert.equal(run.lost, 0, said);
        assert.equal(run.bucketAfter, "water_bucket", said);
        assert.equal(run.waterLeft, 0, said);
      }
    });

    test("the same drop with the use turned off the enderman's eyes (the line's guard): the water a block aside is found and taken back, the report names where it went", async (t) => {
      const run = await columnDrop("turned", { height: 17, enderman: true, asAimed: false });
      const said = JSON.stringify({ ...run, report: run.report?.detail });
      t.diagnostic(said);
      assert.ok(run.report && !run.report.placed, `the water not under the landing: ${said}`);
      assert.ok(run.report.spilledAt, said);
      assert.match(run.report.detail, /the bucket's water went to \(-?\d+, \d+, -?\d+\), not into/);
      assert.equal(run.bucketAfter, "water_bucket", said);
      assert.ok(run.report.refilled, said);
      assert.equal(run.waterLeft, 0, said);
    });

    test("32 from the column with the enderman on the landing: caught, the water back", async (t) => {
      await columnDrop("32 calibration", { height: 32, enderman: false });
      const run = await columnDrop("32", { height: 32, enderman: true });
      const said = JSON.stringify({ ...run, report: run.report?.detail });
      t.diagnostic(said);
      assert.ok(run.report?.placed, said);
      assert.equal(run.lost, 0, said);
      assert.equal(run.bucketAfter, "water_bucket", said);
    });

    test("the breath reflex's drop (out_of_breath) off the column, the enderman on the landing: caught, the water back", async (t) => {
      const run = await columnDrop("breath", { height: 17, enderman: true, breath: true });
      const said = JSON.stringify({ ...run, report: run.report?.detail });
      t.diagnostic(said);
      assert.ok(run.report?.planned, `the breath reflex's planned drop: ${said}`);
      assert.ok(run.report?.placed && run.report.healthAfter >= run.report.healthBefore - 0.01, said);
      assert.equal(run.bucketAfter, "water_bucket", said);
    });

  });
}
