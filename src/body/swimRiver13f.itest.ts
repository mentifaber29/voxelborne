// Server drills of round 13f: open water swum, not bridged (the owner, 2026-11-28: z12c-s7 on server 7 bridged a river
// twice at 69 min, once at the high bank's height, once at the water's, 125 cobblestone carried). A river built in the sky
// (a platform walled with barrier, no way round), 8 wide and 3 deep, still water; the bot on its north bank with the run's
// kit (125 cobblestone, iron chestplate, leggings and boots, a shield, a stone sword, food, doors); a goTo south across,
// as the run's two: by column (goTo({x, z}, {range: 3})) or to a block on the far bank (goTo({x, y, z}, {range: 2})).
// The drills (SWIMRIVER13F, a comma list; all by default):
//   level-xz, level-xyz: both banks level with the water's top;
//   high-xz, high-xyz: the north bank 3 over the water (z12c-s7's east bank), the far bank level;
//   far1-xz, far2-xz, far-high-xz: the north bank level, the south bank 1, 2 or 3 high (the plugin has no way out of the water
//   onto it; swim.ts outOfWater sets a step or a stair of two);
//   boat-lake, boat-cut: a lake 30 across, an oak boat carried (goTo's boat across): the boat back after the ride, and after a
//   ride whose take-back the drill cuts (as a reflex cut z12c-s7's);
//   drowned-xz: level banks, a drowned (no trident) in the river 2 east of the straight way.
// Each rep: one MEASURE line (arrived, seconds to the far bank's ground, blocks placed, blocks over the river after it,
// lowest health, the reflexes).
// SWIMRIVER13F_REPS (default 2) the reps, SWIMRIVER13F_LOG a directory for the per-tick samples.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { eyesInWater } from "./breathing";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.SWIMRIVER13F_REPS ?? 2);
const ONLY = (process.env.SWIMRIVER13F ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.SWIMRIVER13F_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

// The platform: x 9380 to 9420, z 9170 to 9240, its ground's top at y 230 (the feet at 231), barrier walls 8 high round it.
const B = { x0: 9380, x1: 9420, z0: 9170, z1: 9240, y: 230 };
const RIVER_Z = 9200;
const WIDTH = 8;
const DEPTH = 3;
const WALK_X = 9400;
/** The far bank's first row: the river 8 across, or the lake laid for the boat drills (layRiver's width). */
let FAR_BANK = RIVER_Z + WIDTH;

before(async () => {
  arena = await openArena("SwimRiver13f");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  await ow(`kill @e[tag=drill13f]`).catch(() => undefined);
  await ow(`forceload remove ${B.x0 - 8} ${B.z0 - 8} ${B.x1 + 8} ${B.z1 + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const out = await ow(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`);
    if (!/not loaded/i.test(out)) return;
    await sleep(200);
  }
}

let platformLaid = false;
/** The platform with the river across it; the north bank's top `near` over the water's top cell (0 level, 3 high), the south bank's `far`. */
async function layRiver(near: number, far = 0, width = WIDTH): Promise<void> {
  FAR_BANK = RIVER_Z + width;
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  if (!platformLaid) {
    await ow(`forceload add ${B.x0 - 8} ${B.z0 - 8} ${B.x1 + 8} ${B.z1 + 8}`);
    await ow(`tp {bot} ${WALK_X + 0.5} ${B.y + 20} ${RIVER_Z - 6.5}`);
    await eventually(() => !!bot.blockAt(new Vec3(WALK_X, B.y, B.z1)) && !!bot.blockAt(new Vec3(WALK_X, B.y, B.z0)), "the platform's chunks in", 30000);
    platformLaid = true;
  } else await ow(`tp {bot} ${WALK_X + 0.5} ${B.y + 12} ${RIVER_Z - 6.5}`);
  await ow(`kill @e[tag=drill13f]`).catch(() => undefined);
  for (let z = B.z0; z <= B.z1; z += 20) await fill(B.x0, B.y + 1, z, B.x1, B.y + 10, Math.min(B.z1, z + 19), "air");
  for (const [x0, z0, x1, z1] of [[B.x0 - 1, B.z0 - 1, B.x1 + 1, B.z0 - 1], [B.x0 - 1, B.z1 + 1, B.x1 + 1, B.z1 + 1], [B.x0 - 1, B.z0, B.x0 - 1, B.z1], [B.x1 + 1, B.z0, B.x1 + 1, B.z1]]) await fill(x0, B.y - 5, z0, x1, B.y + 8, z1, "barrier");
  for (let z = B.z0; z <= B.z1; z += 20) await fill(B.x0, B.y - 5, z, B.x1, B.y - 1, Math.min(B.z1, z + 19), "stone");
  for (let z = B.z0; z <= B.z1; z += 20) await fill(B.x0, B.y, z, B.x1, B.y, Math.min(B.z1, z + 19), "grass_block");
  if (near > 0) await fill(B.x0, B.y + 1, B.z0, B.x1, B.y + near, RIVER_Z - 1, "grass_block");
  if (far > 0) for (let z = FAR_BANK; z <= B.z1; z += 20) await fill(B.x0, B.y + 1, z, B.x1, B.y + far, Math.min(B.z1, z + 19), "grass_block");
  const bed = B.y - DEPTH;
  await fill(B.x0, bed + 1, RIVER_Z, B.x1, B.y + Math.max(near, far), FAR_BANK - 1, "air");
  await fill(B.x0, bed + 1, RIVER_Z, B.x1, B.y, FAR_BANK - 1, "water");
  await sleep(1000);
  for (const type of ["item", "drowned", "squid", "salmon", "cod", "glow_squid", "zombie", "skeleton", "creeper", "spider"]) await ow(`kill @e[type=${type},x=${WALK_X},y=${B.y},z=${RIVER_Z},distance=..80]`).catch(() => undefined);
}

type Kit = Array<[string, number]>;
/** z12c-s7's kit at 69 min, in short: its blocks (125 cobblestone), its armour and shield worn, a sword, food, doors. */
const RUN_KIT: Kit = [["cobblestone", 64], ["cobblestone", 61], ["stone_sword", 1], ["iron_pickaxe", 1], ["cooked_porkchop", 6], ["oak_door", 3]];

async function kit(extra: Kit = []): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of [...RUN_KIT, ...extra]) await cmd(`give {bot} minecraft:${item} ${n}`);
  for (const [slot, item] of [["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => inventoryCount(bot, "cobblestone") >= 125 && inventoryCount(bot, "stone_sword") >= 1, "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function placeBot(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1.5 && !!bot.entity.onGround, "the bot at its start", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(800);
}

interface Measured {
  alive: boolean;
  /** Blocks in the river's box after the run (cobblestone over or in the water: a bridge). */
  overRiver: number;
  /** Of them, those not in the far bank's last water row (a step or a stair set against the bank is in that row). */
  bridge: number;
  arrived: number | null;
  placed: number;
  lowest: number;
  at: Vec3;
  program: string;
  lines: string[];
  inWater: number;
  /** The hurts taken (health drops). */
  hurts: number;
  /** Boats carried at the end, and when the drill's cut came (s). */
  boats: number;
  cutAt: string | null;
  /** The program's runs: again 3 s after each end short of the far bank (the model's next turn). */
  runs: number;
}

/**
 * The reflexes on and the program run, again 3 s after each end short of the far bank (the model's next turn), `ms` in all:
 * when it reached the far bank's ground, the blocks it placed, the lowest health.
 */
async function measure(label: string, ms: number, program: string, o: { cutOn?: RegExp; tailMs?: number } = {}): Promise<Measured> {
  const bot = arena.bot;
  // The boat drills: the boat's lines (boat_water, boat_down) into the samples; with `cutOn` the program interrupted at the
  // first such line (as a reflex cut z12c-s7's take-back at 62.1 min), not run again, and `tailMs` more with the reflexes on.
  let cutAt: string | null = null;
  const onBoat = (kind: string) => (what: string): void => {
    samples.push(`${stamp()} ${kind} ${what}`);
    if (o.cutOn && cutAt === null && o.cutOn.test(what)) {
      cutAt = stamp();
      arena.body.interrupt("the drill's cut (as a reflex cut the take-back)");
    }
  };
  const onWaterLine = onBoat("boat_water");
  const onDownLine = onBoat("boat_down");
  bot.on("boat_water" as never, onWaterLine as never);
  bot.on("boat_down" as never, onDownLine as never);
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  let lowest = bot.health;
  let hurts = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01) hurts++;
    lastHealth = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("health", onHealth);
  const before = inventoryCount(bot, "cobblestone");
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toPlace?: unknown[] }> }): void => {
    const p = r.path ?? [];
    samples.push(`${stamp()} path_update ${r.status} ${p.length} placing ${p.reduce((s, n) => s + (n.toPlace?.length ?? 0), 0)}: ${p.slice(0, 8).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`).join(" ")}`);
  };
  bot.on("path_update" as never, onPath as never);
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let ended = false;
  let arrived: number | null = null;
  let inWater = 0;
  let runs = 0;
  let endedAt = 0;
  const outcomes: string[] = [];
  let run: Promise<void> = Promise.resolve();
  const start = (): void => {
    runs++;
    ended = false;
    samples.push(`${stamp()} program run ${runs}`);
    run = arena.body.runProgram(program, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 300)}` : ""}`;
        outcomes.push(outcome);
        ended = true;
        endedAt = Date.now();
      },
      (e: unknown) => {
        outcome = `threw: ${String(e)}`;
        outcomes.push(outcome);
        ended = true;
        endedAt = Date.now();
      }
    );
  };
  try {
    arena.body.reflexes.start();
    start();
    while (Date.now() - t0 < ms + 5000 && !died) {
      if (ended) {
        if (cutAt !== null) {
          if (Date.now() - endedAt >= (o.tailMs ?? 0)) break;
        } else {
          // The boat drills: `tailMs` more after the end too, the reflexes on (the model's turn between programs).
          if (arrived !== null && o.tailMs && Date.now() - endedAt < o.tailMs) {
            await sleep(100);
            continue;
          }
          if (arrived !== null || Date.now() - t0 > ms - 5000) break;
          if (Date.now() - endedAt >= 3000) start();
        }
      }
      const p = bot.entity.position;
      if (arrived === null && p.z >= FAR_BANK + 0.5 && bot.entity.onGround) arrived = Number(stamp());
      if ((bot.entity as unknown as { isInWater?: boolean }).isInWater) inWater++;
      if (LOG_DIR) {
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        samples.push(`${stamp()} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"}${(bot.entity as unknown as { isInWater?: boolean }).isInWater ? "W" : ""} eyes:${eyesInWater(bot) ? "W" : "air"} keys:${keys} hp:${bot.health.toFixed(1)}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("health", onHealth);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("boat_water" as never, onWaterLine as never);
    bot.removeListener("boat_down" as never, onDownLine as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 200)}`] : []));
  const placed = Math.max(0, before - inventoryCount(bot, "cobblestone"));
  let overRiver = 0;
  let bridge = 0;
  for (let x = B.x0; x <= B.x1; x++) for (let y = B.y - DEPTH + 1; y <= B.y + 8; y++) for (let z = RIVER_Z; z < FAR_BANK; z++) {
    if (bot.blockAt(new Vec3(x, y, z))?.name !== "cobblestone") continue;
    overRiver++;
    if (z < FAR_BANK - 1) bridge++;
  }
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, `placed ${placed}`, ...lines, "", ...samples].join("\n"));
  }
  return { alive: !died, bridge, hurts, boats: inventoryCount(bot, "oak_boat"), cutAt, overRiver, arrived, placed, lowest, at: bot.entity.position.clone(), program: outcomes.length > 1 ? outcomes.map((o, i) => `run ${i + 1}: ${o}`).join("; ") : outcome, lines, inWater: Math.round(inWater / 10), runs };
}

const PROGRAMS: Record<"xz" | "xyz", () => string> = {
  // goTo by column (the run's 68.98 min: goTo({x: -4755, z: 13970}, {range: 3, timeoutMs: 30000})).
  xz: () => `const r = await mc.goTo({x: ${WALK_X + 0.5}, z: ${FAR_BANK + 5.5}}, {range: 3, timeoutMs: 30000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position};`,
  // goTo a block on the far bank (the run's 69.60 min: goTo({x: -4754, y: 62, z: 13987}, {range: 2, timeoutMs: 30000})).
  xyz: () => `const r = await mc.goTo({x: ${WALK_X}, y: ${B.y}, z: ${FAR_BANK + 5}}, {range: 2, timeoutMs: 30000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position};`
};

/** A drill: `reps` times the river laid, the kit, the bot on the north bank 4 before the water, the program; the MEASURE lines. */
async function drill(t: TestContext, name: string, near: number, program: keyof typeof PROGRAMS, drowned: boolean, far = 0): Promise<Measured[]> {
  const out: Measured[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    await fresh();
    await layRiver(near, far);
    await kit();
    await placeBot({ x: WALK_X + 0.5, y: B.y + 1 + near, z: RIVER_Z - 4.5 });
    if (drowned) {
      const s = await ow(`summon minecraft:drowned ${WALK_X + 2.5} ${B.y - 1} ${RIVER_Z + 4.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["drill13f"]}`);
      assert.match(s, /Summoned/, s);
      await ow(`item replace entity @e[tag=drill13f,limit=1] weapon.mainhand with minecraft:air`);
      await sleep(500);
    }
    const m = await measure(`${name}-${rep + 1}`, 60000, PROGRAMS[program]());
    t.diagnostic(
      `MEASURE ${name} rep ${rep + 1}: ${m.alive ? "alive" : "DEAD"}, ${m.arrived !== null ? `arrived after ${m.arrived} s` : "NOT across"}, runs ${m.runs}, placed ${m.placed}, over the river ${m.overRiver} (bridge ${m.bridge}), lowest health ${m.lowest.toFixed(1)}, hurts ${m.hurts}, in water ${m.inWater} s, at (${m.at.x.toFixed(1)}, ${m.at.y.toFixed(1)}, ${m.at.z.toFixed(1)}); program ${m.program}; ${m.lines.join(" | ") || "no reflex"}`
    );
    out.push(m);
    await ow(`kill @e[tag=drill13f]`).catch(() => undefined);
  }
  return out;
}

describe("13f: open water swum, not bridged (z12c-s7, 69 min)", () => {
  for (const [name, near, program] of [
    ["level-xz", 0, "xz"],
    ["level-xyz", 0, "xyz"],
    ["high-xz", 3, "xz"],
    ["high-xyz", 3, "xyz"]
  ] as const) {
    test(`${name}: the river 8 wide, the north bank ${near ? "3 high" : "level"}, goTo ${program === "xz" ? "by column" : "a block"} across: across, alive, no block placed`, { skip: !want(name) }, async (t) => {
      const ms = await drill(t, name, near, program, false);
      for (const m of ms) {
        assert.ok(m.alive, `alive: ${m.lines.join(" | ")}`);
        assert.ok(m.arrived !== null, `across: ${m.program}`);
        assert.equal(m.placed, 0, `no block placed (${m.placed}): ${m.program}`);
      assert.equal(m.overRiver, 0, `no block over the river (${m.overRiver})`);
        assert.equal(m.overRiver, 0, `no block over the river (${m.overRiver})`);
      }
    });
  }

  for (const [name, far] of [
    ["far1-xz", 1],
    ["far2-xz", 2],
    ["far-high-xz", 3]
  ] as const) {
    test(`${name}: the north bank level, the south bank ${far} high (no move out of deep water onto it in the plugin's moves; swim.ts outOfWater's step or stair for one or two), goTo by column across: across, alive, no block over the river`, { skip: !want(name) }, async (t) => {
      const ms = await drill(t, name, 0, "xz", false, far);
      for (const m of ms) {
        assert.ok(m.alive, `alive: ${m.lines.join(" | ")}`);
        assert.ok(m.arrived !== null, `across: ${m.program}`);
        // A step or a stair against the far bank (the way out of the water) is in its last water row: no bridge.
        assert.equal(m.bridge, 0, `no bridge over the river (${m.bridge} of ${m.overRiver} in the river): ${m.program}`);
      }
    });
  }

  // The owner's word (2026-11-28): after every boat ride the boat is picked up again. A lake 30 across (goTo's
  // boat across open water, BOAT_ACROSS_FROM 16), the run's kit and an oak boat: the plain crossing, and the crossing whose
  // take-back a reflex cuts at the first "out of the boat" (z12c-s7, 62.1 min: go_below cut it; the boat stayed in the
  // water), 25 s more with the reflexes on and no program (the model's turn between programs).
  for (const [name, cut] of [
    ["boat-lake", false],
    ["boat-cut", true]
  ] as const) {
    test(`${name}: a lake 30 across, a boat carried, goTo by column across${cut ? ", the take-back cut by the drill at the first 'out of the boat'" : ""}: the boat back`, { skip: !want(name) }, async (t) => {
      const ms: Measured[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        await fresh();
        await layRiver(0, 0, 30);
        await kit([["oak_boat", 1]]);
        // At the shore (goTo takes the boat only with water to set it on at hand: boatAcrossHelps).
        await placeBot({ x: WALK_X + 0.5, y: B.y + 1, z: RIVER_Z - 0.5 });
        const m = await measure(`${name}-${rep + 1}`, 60000, PROGRAMS.xz(), cut ? { cutOn: /^out of the boat/, tailMs: 25000 } : { tailMs: 20000 });
        t.diagnostic(`MEASURE ${name} rep ${rep + 1}: ${m.alive ? "alive" : "DEAD"}, boats ${m.boats}, ${m.arrived !== null ? `across after ${m.arrived} s` : "not across"}${m.cutAt !== null ? `, cut at ${m.cutAt} s` : ""}, runs ${m.runs}, lowest health ${m.lowest.toFixed(1)}, at (${m.at.x.toFixed(1)}, ${m.at.y.toFixed(1)}, ${m.at.z.toFixed(1)}); program ${m.program}; ${m.lines.join(" | ") || "no reflex"}`);
        ms.push(m);
      }
      for (const m of ms) {
        assert.ok(m.alive, `alive: ${m.lines.join(" | ")}`);
        assert.equal(m.boats, 1, `the boat back: ${m.program}; ${m.lines.join(" | ")}`);
      }
    });
  }

  test("drowned-xz: level banks, a drowned in the river 2 off the way, goTo by column across: across, alive, no block placed", { skip: !want("drowned-xz") }, async (t) => {
    const ms = await drill(t, "drowned-xz", 0, "xz", true);
    for (const m of ms) {
      assert.ok(m.alive, `alive: ${m.lines.join(" | ")}`);
      assert.ok(m.arrived !== null, `across: ${m.program}`);
      assert.equal(m.placed, 0, `no block placed (${m.placed}): ${m.program}`);
      assert.equal(m.overRiver, 0, `no block over the river (${m.overRiver})`);
    }
  });
});
