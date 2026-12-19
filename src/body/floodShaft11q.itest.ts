// Round 11q on the server (docs/phases/11q.md): z11a-s7's flooded shaft (line 5bbb0b2, server 7, 50.2 to 88.7 min; the
// fixture 11q-z11a-s7-shaft read from a copy of server 7's region file after the run, the run's digs round the column put
// back as rock: testing/shaft11q.ts). From its iron-level tunnel at y 17 the model's mc.goTo({x:16442, y:50, z:774}) went
// for a cell in an aquifer's pocket closed in the rock; the tunnel towered the bot up the column one wide, and at the leg's
// timeout the opening into the water (4o2) dug up into the pocket: its water fell down the shaft onto the bot. With 3 doors
// carried, each air reaction took a door's breath and left the water coming; the shaft stayed flooded for 38 min.
//
// Cases (FLOOD11Q names them, a comma list, all by default; FLOOD11Q_REPS the reps of each, default 4):
//   goto   the run's program from the run's spot in the tunnel: the goTo as the model wrote it (range 2, 90 s), then 60 s
//          with the reflexes on and no program. An iron pickaxe (the run's worn stone and iron ones took 60 s to y 41; with
//          a fresh one the line's tower climbs to y 38 to 44 in the leg's 60 s, some reps a step aside under the pocket's
//          foot, and its opening at the timeout floods the shaft when the pocket is within its 5 blocks).
//   mine   the second flood (59.4 min): dry on its pillar in the column at z 772 (feet at 45, the cells to 47 dug), the
//          model's mc.mine of the stone at 48 under the pocket's water at 49; then 45 s with the reflexes on.
//   flood  the moment after the opening: the bot on its pillar's top at y 41, the column open over it to the pocket's foot
//          (the cells the line's opening dug, 44 to 47, set to air at the start), 120 s with the reflexes on and no program.
// One MEASURE line a rep. Asserted (FLOOD11Q_ASSERT, default on): goto and mine refused at once and the eyes never in
// water; flood out of the water (eyes, feet and the cell over the head dry 3 s) within 30 s, alive. Needs a running server (MC_SERVER, under lockrun); the
// place is laid from the fixture at its own coordinates in the overworld (every pool server runs the seed mcagent-eval).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { atTheTowerTop, beforeTheTower, POCKET_FOOT_Y, SHAFT, TOWER_TOP_Y, TUNNEL_Y } from "./testing/shaft11q";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.FLOOD11Q ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.FLOOD11Q_REPS ?? 4);
const CHECK = process.env.FLOOD11Q_ASSERT !== "0";
const TREE = process.env.FLOOD11Q_TREE ?? "fix";
const TAG = "flood11q";

const SITE = readSite("11q-z11a-s7-shaft");
const BEFORE = beforeTheTower(SITE);
const TOP = atTheTowerTop(SITE);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("FloodBot11q");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const wetAt = (dy: number): boolean => holdsWater(arena.bot.blockAt(arena.bot.entity.position.offset(0, dy, 0).floored()));
const eyesWet = (): boolean => wetAt(1.62);
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

/** z11a-s7's kit at 49 min (its own notes and inventory): full iron, a shield, 3 spruce doors, cobblestone, a bucket. */
async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  const items: Array<[string, number]> = [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["cobblestone", 64], ["cobblestone", 58], ["spruce_door", 3], ["bucket", 1], ["crafting_table", 1], ["sweet_berries", 26], ["raw_iron", 46]];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(arena.bot, "spruce_door") >= 3 && inventoryCount(arena.bot, "cobblestone") >= 122, "the kit", 8000);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
}

/** The place laid as `site` has it (the bot over it first, its chunks in), the bot at `at` in it, healed, its kit given. */
async function lay(site: typeof SITE, at: { x: number; y: number; z: number }): Promise<void> {
  await layWith(site, at, []);
}

/** As lay, with `changes` (commands in the overworld) sent after the fixture's lay, before the bot goes in. */
async function layWith(site: typeof SITE, at: { x: number; y: number; z: number }, changes: string[]): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${at.x} ${site.kept.y1 + 40} ${at.z}`);
  // Out of the box before the lay (a rep after one in it: the box's first fill round the bot is in-wall hurts, and the
  // free_head reflex digs round the eyes when the reflexes come on).
  await eventually(() => Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 1 && bot.entity.position.y > site.kept.y1 + 20 && !!bot.blockAt(new Vec3(at.x + 6, at.y, at.z + 6)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  for (const c of changes) await ow(c);
  await sleep(2500);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && bot.entity.onGround, "the bot at its spot", 15000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await kit();
  await killMobs();
  await eventually(() => bot.health >= 20 && (bot.oxygenLevel ?? 20) >= 20, "full health and air", 10000);
  await sleep(4000);
  if (process.env.FLOOD11Q_DEBUG) console.log(`${TAG} at ${JSON.stringify(bot.entity.position)}; server ${await cmd("data get entity {bot} Pos")}; head sides ${[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => bot.blockAt(new Vec3(Math.floor(at.x) + dx, Math.floor(at.y) + 1, Math.floor(at.z) + dz))?.name).join(",")}`);
}

async function killMobs(): Promise<void> {
  for (const type of ["zombie", "skeleton", "creeper", "spider", "cave_spider", "drowned", "enderman", "witch", "item"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..40]`).catch(() => undefined);
}

interface Seen {
  died: boolean;
  lowest: number;
  leastAir: number;
  /** Seconds from the watch's start to the eyes first in water, and to the eyes and feet out of it 3 s on end after that. */
  firstWet: number | null;
  dry: number | null;
  wetSeconds: number;
  lines: string[];
}

/**
 * Watched (or until a death), the reflexes on, every 100 ms: `ms` from the start, and `afterMs` past the end of `during` (a
 * program, or the opening's commands) run meanwhile. In the water: the eyes', the feet's or the cell over the head's (a
 * door's breath has dry eyes and feet in the door, the water still coming down over it).
 */
async function watch(ms: number, during: () => Promise<unknown>, afterMs = 0): Promise<Seen> {
  const bot = arena.bot;
  const cursor = arena.body.events.cursor();
  const seen: Seen = { died: false, lowest: bot.health, leastAir: bot.oxygenLevel ?? 20, firstWet: null, dry: null, wetSeconds: 0, lines: [] };
  const onDeath = (): void => {
    seen.died = true;
  };
  bot.once("death", onDeath);
  const t0 = Date.now();
  let dryFrom: number | null = null;
  let endedAt: number | null = null;
  const job = during().finally(() => (endedAt = Date.now()));
  const overHead = (): boolean => holdsWater(bot.blockAt(new Vec3(Math.floor(bot.entity.position.x), Math.floor(bot.entity.position.y + 1.62) + 1, Math.floor(bot.entity.position.z))));
  try {
    arena.body.reflexes.start();
    let last = Date.now();
    let kills = 0;
    while ((Date.now() - t0 < ms || endedAt === null || Date.now() - endedAt < afterMs) && !seen.died) {
      const now = Date.now();
      const s = (now - t0) / 1000;
      const wet = eyesWet() || wetAt(0.1) || overHead();
      if (eyesWet()) {
        seen.wetSeconds += (now - last) / 1000;
        if (seen.firstWet === null) seen.firstWet = r1(s);
      }
      last = now;
      if (seen.firstWet !== null && seen.dry === null) {
        if (wet) dryFrom = null;
        else if (dryFrom === null) dryFrom = s;
        else if (s - dryFrom >= 3) seen.dry = r1(dryFrom);
      }
      seen.lowest = Math.min(seen.lowest, bot.health);
      seen.leastAir = Math.min(seen.leastAir, bot.oxygenLevel ?? 20);
      if (now - t0 > kills * 10000) {
        kills += 1;
        await killMobs();
      }
      await sleep(100);
    }
    await job.catch(() => undefined);
  } finally {
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  seen.lowest = seen.died ? 0 : r1(seen.lowest);
  seen.wetSeconds = r1(seen.wetSeconds);
  seen.lines = reflexLines(cursor);
  if (process.env.FLOOD11Q_DEBUG) for (const e of arena.body.events.since(cursor).slice(0, 40)) console.log(`${TAG} event ${JSON.stringify(e).slice(0, 300)}`);
  return seen;
}

/** The column's water cells from the tunnel up to the cell over the bot's head (the flood still running down onto it). */
function columnWater(): number {
  let n = 0;
  const top = Math.min(POCKET_FOOT_Y - 1, Math.floor(arena.bot.entity.position.y + 1.62) + 1);
  for (let y = TUNNEL_Y; y <= top; y++) if (holdsWater(arena.bot.blockAt(new Vec3(SHAFT.x, y, SHAFT.z)))) n += 1;
  return n;
}

function measure(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

const count = (lines: string[], re: RegExp): number => lines.filter((l) => re.test(l)).length;

test("goto: the run's mc.goTo({x:16442, y:50, z:774}) from its tunnel, a cell in the aquifer's pocket closed over the head", { skip: !want("goto"), timeout: REPS * 420_000 }, async (t) => {
  const at = { x: SHAFT.x + 0.5, y: TUNNEL_Y, z: SHAFT.z + 0.5 };
  const outcomes: Array<{ status: string; seconds: number; seen: Seen }> = [];
  for (let rep = 0; rep < REPS; rep++) {
    await lay(BEFORE, at);
    let status = "";
    let error = "";
    let seconds = 0;
    const seen = await watch(
      0,
      async () => {
        const t0 = Date.now();
        const r = await arena.body.runProgram("const r=await mc.goTo({x:16442,y:50,z:774},{range:2,timeoutMs:90000});\nreturn {position:r.position,distance:r.distance};", { timeoutMs: 120_000 });
        seconds = r1((Date.now() - t0) / 1000);
        status = r.status;
        error = r.error ? `${r.error.code}: ${r.error.message}` : JSON.stringify(r.value);
      },
      60_000
    );
    const p = arena.bot.entity.position;
    const data = { status, seconds, error: error.slice(0, 400), died: seen.died, firstWet: seen.firstWet, dry: seen.dry, wetSeconds: seen.wetSeconds, leastAir: seen.leastAir, lowest: seen.lowest, surface: count(seen.lines, /^surface/), seals: count(seen.lines, /sealed the hole over the head/), doors: count(seen.lines, /air from a door/), columnWater: columnWater(), at: `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`, lines: seen.lines.map((l) => l.slice(0, 200)) };
    measure("goto", rep, data);
    t.diagnostic(`rep ${rep + 1}: ${JSON.stringify({ ...data, lines: data.lines.length })}`);
    outcomes.push({ status, seconds, seen });
  }
  if (CHECK) {
    for (const o of outcomes) {
      assert.equal(o.status, "error", "the goTo refused");
      assert.ok(o.seconds < 5, `refused at once: ${o.seconds} s`);
      assert.equal(o.seen.firstWet, null, "the eyes never in water");
      assert.ok(!o.seen.died, "alive");
    }
  }
});

test("mine: dry on its pillar in the shaft at z 772, the model's mc.mine of the stone under the pocket over its head (59.4 min)", { skip: !want("mine"), timeout: REPS * 240_000 }, async (t) => {
  const at = { x: SHAFT.x + 0.5, y: 45, z: 772.5 };
  const outcomes: Array<{ status: string; seen: Seen }> = [];
  for (let rep = 0; rep < REPS; rep++) {
    // The run's column at z 772 by then: its pillar's top at 44, the cells to 47 dug by hand, the stone at 48 under the
    // pocket's water at 49 (the fixture's rock round it).
    const site = BEFORE;
    await layWith(site, at, [`setblock ${SHAFT.x} 44 772 minecraft:cobblestone`, `fill ${SHAFT.x} 45 772 ${SHAFT.x} 47 772 minecraft:air`]);
    let status = "";
    let error = "";
    const seen = await watch(
      0,
      async () => {
        const r = await arena.body.runProgram("const r=await mc.mine({x:16442,y:48,z:772},{allowNoDrop:true});\nreturn {mined:r.mined, position:mc.observe().position};", { timeoutMs: 60_000 });
        status = r.status;
        error = r.error ? `${r.error.code}: ${r.error.message}` : JSON.stringify(r.value);
      },
      45_000
    );
    const p = arena.bot.entity.position;
    const data = { status, error: error.slice(0, 300), died: seen.died, firstWet: seen.firstWet, dry: seen.dry, wetSeconds: seen.wetSeconds, leastAir: seen.leastAir, lowest: seen.lowest, surface: count(seen.lines, /^surface/), seals: count(seen.lines, /sealed the hole over the head/), doors: count(seen.lines, /air from a door/), at: `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`, lines: seen.lines.map((l) => l.slice(0, 200)) };
    measure("mine", rep, data);
    t.diagnostic(`rep ${rep + 1}: ${JSON.stringify({ ...data, lines: data.lines.length })}`);
    outcomes.push({ status, seen });
  }
  if (CHECK) {
    for (const o of outcomes) {
      assert.equal(o.status, "error", "the dig refused");
      assert.equal(o.seen.firstWet, null, "the eyes never in water");
    }
  }
});

test("flood: the pocket's water down the shaft onto the bot at the tower's top, 3 doors carried", { skip: !want("flood"), timeout: REPS * 300_000 }, async (t) => {
  const at = { x: SHAFT.x + 0.5, y: TOWER_TOP_Y, z: SHAFT.z + 0.5 };
  const outcomes: Seen[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    await lay(TOP, at);
    // The opening the line's goTo dug at its timeout: the four cells from over the tower's last dig up to the pocket's foot.
    const seen = await watch(120_000, async () => {
      for (let y = TOWER_TOP_Y + 3; y < POCKET_FOOT_Y; y++) await ow(`setblock ${SHAFT.x} ${y} ${SHAFT.z} minecraft:air`);
    });
    const p = arena.bot.entity.position;
    const data = { died: seen.died, firstWet: seen.firstWet, dry: seen.dry, wetSeconds: seen.wetSeconds, leastAir: seen.leastAir, lowest: seen.lowest, surface: count(seen.lines, /^surface/), seals: count(seen.lines, /sealed the hole over the head/), doors: count(seen.lines, /air from a door/), columnWater: columnWater(), at: `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`, lines: seen.lines.map((l) => l.slice(0, 200)) };
    measure("flood", rep, data);
    t.diagnostic(`rep ${rep + 1}: ${JSON.stringify({ ...data, lines: data.lines.length })}`);
    outcomes.push(seen);
  }
  if (CHECK) {
    for (const o of outcomes) {
      assert.ok(!o.died, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.firstWet !== null, "the water came down");
      assert.ok(o.dry !== null && o.dry <= 30, `out of the water within 30 s: ${o.dry}; ${o.lines.join(" | ")}`);
    }
  }
});
