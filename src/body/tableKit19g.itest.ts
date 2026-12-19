// Round 19g on the server (docs/phases/19g.md, tableKit.ts): the crafting table in the base kit. z19a-s1 (the line e8efd24d, server
// 1) went into the End at 335.4 min with no crafting table and no planks: at 320.6 min, in the stronghold search's shaft at
// (15316, 26, 7140), the model's own program turned its last 20 planks into sticks and placed its last table to make one stone
// pickaxe, and nothing took that table back. The End's pickaxe broke and could not be made again.
// The place: fixtures/sites/19g-z19a-s1-shaft (read offline from a copy of server-data/world.z19a-s1-death's region file), laid
// where the death world had it, as it stood at 320.6 min (atTheCrafts: the table out of its cell, the staircase the search dug
// on down after 320.6 filled again, the cells round the feet as the model's own look at 320.23 read them). The bot on the
// shaft's floor at (15316.5, 26, 7140.5); the kit's craft things as the run's at 320.57 min (20 birch planks, 5 sticks,
// cobblestone; no pickaxe), iron armour and a shield worn; reflexes off (the arena's) but in the case "kit".
// The cases (TABLE19G names them, a comma list; default all; TABLE19G_REPS the reps of each arm, default 4):
//   run   a table carried, the model's program as it wrote it (320.6 min): mc.craft("stick", 40), mc.place("crafting_table",
//         {15315, 27, 7140}), mc.craft("stone_pickaxe", 1).
//   none  no table carried (as if 313.96's cut take-back had left the last): mc.craft("stick", 40) alone.
//   after each rep of run and none: the bot taken up to the sky arena, away from any table, asked mc.craft("stone_pickaxe"): what
//         the End asked of the kit when its pickaxe broke.
//   kit   no table carried, two stone pickaxes (nothing else to make), the reflexes on and no program for 20 s: the quiet
//         moment's early gear (earlyGear.ts) makes the kit's table of 4 of the planks.
// The arms: TABLE19G_ARM "line", "fix" or "both" (default both): tableKit.ts tableKitKnobs all off (the line) or all on.
// Measured (one MEASURE line a rep): the program's outcome and error, the table carried, the planks and sticks, the pickaxes,
// tables standing within 8, the station lines, the "placed" events (what memory hears), and the craft away from the place.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "19g table" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tableKit19g.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { tableKitKnobs } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { mapSite } from "./testing/fall12s";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const TAG = "[19g]";
const ONLY = (process.env.TABLE19G ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TABLE19G_REPS ?? 4);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.TABLE19G_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

/** Where the bot stood at 320.6 min (the shaft's floor), and the cell the model placed its table in. */
const FEET = { x: 15316.5, y: 26, z: 7140.5 };
const TABLE_CELL = { x: 15315, y: 27, z: 7140 };
/** The model's look round the feet at 320.23 min (the cells it read, "unseen" ones left out). */
const LOOKED: Array<[number, number, number, string]> = [
  [15315, 26, 7140, "granite"], [15315, 27, 7139, "granite"], [15315, 27, 7140, "air"], [15315, 27, 7141, "diorite"], [15315, 28, 7140, "granite"],
  [15315, 28, 7141, "stone"], [15316, 26, 7139, "granite"], [15316, 26, 7140, "air"], [15316, 26, 7141, "stone"], [15316, 27, 7139, "air"],
  [15316, 27, 7140, "air"], [15316, 27, 7141, "air"], [15316, 28, 7139, "granite"], [15316, 28, 7140, "air"], [15316, 28, 7141, "air"],
  [15317, 26, 7140, "stone"], [15317, 27, 7139, "diorite"], [15317, 27, 7140, "air"], [15317, 27, 7141, "stone"], [15317, 28, 7140, "stone"],
  [15317, 28, 7141, "air"]
];

/**
 * The shaft as it stood at 320.6 min: the table out of its cell (the model placed it then); the staircase the search dug on
 * down after it (from the feet's level, x 15314 to 15320, z 7138 to 7144) stone again; the model's look of 320.23 as it read it.
 */
function atTheCrafts(): ReturnType<typeof readSite> {
  const looked = new Map(LOOKED.map(([x, y, z, s]) => [`${x},${y},${z}`, `minecraft:${s}`]));
  return mapSite(readSite("19g-z19a-s1-shaft"), "19g-z19a-s1-shaft at 320.6 min", (p, s) => {
    const seen = looked.get(`${p.x},${p.y},${p.z}`);
    if (seen) return seen;
    if (p.x === TABLE_CELL.x && p.y === TABLE_CELL.y && p.z === TABLE_CELL.z) return "minecraft:air";
    const dugLater = p.y <= 26 && p.x >= 15314 && p.x <= 15320 && p.z >= 7138 && p.z <= 7144;
    if (dugLater && /^minecraft:(air|cave_air)$/.test(s)) return "minecraft:stone";
    return s;
  });
}

const SITE = atTheCrafts();
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function setArm(arm: "line" | "fix"): void {
  tableKitKnobs.kit = arm === "fix";
  tableKitKnobs.placed = arm === "fix";
  tableKitKnobs.reserve = arm === "fix";
  // 19g4 (docs/phases/19g4.md, tableKit.ts hold): the quiet moment makes no table ahead any more; the case "kit" measures 19g's
  // make, so the knob is off here in both arms. 19g4's own drill (tableKit19g4.itest.ts) measures the moment with it on.
  tableKitKnobs.hold = false;
}

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

function standing(): number {
  const id = arena.bot.registry.blocksByName.crafting_table.id;
  return arena.bot.findBlocks({ matching: id, maxDistance: 8, count: 8 }).length;
}

function measure(name: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("TableKitBot19g");
  await cmd("difficulty easy");
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${FEET.x} ${SITE.kept.y1 + 60} ${FEET.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - FEET.x, bot.entity.position.z - FEET.z) < 1 && !!bot.blockAt(new Vec3(FEET.x + 6, FEET.y, FEET.z + 6)), "the bot over the place, its chunks in", 60000);
  await sleep(1500);
  await laySite(ow, SITE);
  await sleep(2000);
});

after(async () => {
  arena?.body.reflexes.stop();
  setArm("fix");
  tableKitKnobs.hold = true;
  await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The place as at 320.6 min again (what the last rep changed), the bot on the shaft's floor, healed, the mobs and items gone. */
async function atThePlace(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await cmd("time set day");
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.8, "the bot on the shaft's floor", 15000);
  // The box's chunks at the client before the patch reads them (an unloaded cell reads null and is passed over).
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.y0, K.z0], [K.x1, K.y1, K.z1], [K.x0, K.y1, K.z1], [K.x1, K.y0, K.z0]].every(([x, y, z]) => !!bot.blockAt(new Vec3(x, y, z))), "the box's chunks at the client", 15000);
  await sleep(500);
  await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 800);
  await eventually(() => standing() === 0, "no table standing in the shaft", 5000);
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.6 && bot.entity.onGround, "the bot at its spot", 15000);
  for (const type of ["zombie", "skeleton", "creeper", "spider", "cave_spider", "enderman", "witch", "item"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..40]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** z19a-s1's craft things at 320.57 min (and some of the shaft's spoil), iron worn and a shield in the off hand. */
async function kit(opts: { table: boolean; pickaxes?: number }): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "an empty inventory");
  const items: Array<[string, number]> = [["birch_planks", 20], ["stick", 5], ["cobblestone", 64], ["cobblestone", 64], ["stone_sword", 1], ["gravel", 21], ["granite", 7], ["dirt", 3], ["cooked_porkchop", 7]];
  if (opts.table) items.push(["crafting_table", 1]);
  if (opts.pickaxes) items.push(["stone_pickaxe", opts.pickaxes]);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried().birch_planks ?? 0) === 20 && (carried().cobblestone ?? 0) === 128 && (carried().cooked_porkchop ?? 0) === 7 && (!opts.table || carried().crafting_table === 1), "the kit", 8000);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await sleep(600);
}

/** The bot up in the sky arena, away from any table, the kit kept: mc.craft("stone_pickaxe") there (the End's need). */
async function craftAway(): Promise<{ status: string; error: string | null; table: string | null; carried: Record<string, number> }> {
  const bot = arena.bot;
  const o = arena.origin;
  await ow(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 0.5)) < 0.6 && bot.entity.onGround, "the bot in the arena", 15000);
  await sleep(500);
  const out = await arena.body.runProgram('const r = await mc.craft("stone_pickaxe"); return r;', { timeoutMs: 60000 });
  const c = carried();
  return { status: out.status, error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 300) : null, table: (out.value as { table?: string } | undefined)?.table ?? null, carried: { crafting_table: c.crafting_table ?? 0, birch_planks: c.birch_planks ?? 0, stick: c.stick ?? 0, stone_pickaxe: c.stone_pickaxe ?? 0 } };
}

/** The model's program at 320.6 min, as it wrote it. */
const RUN_PROGRAM = [
  'await mc.craft("stick",40);',
  'const placed=await mc.place("crafting_table",{x:15315,y:27,z:7140});',
  'log("table placed",placed);',
  'const pick=await mc.craft("stone_pickaxe",1);',
  "return {pick,inventory:mc.inventory(),position:mc.observe().position};"
].join("\n");

async function craftCase(name: "run" | "none", arm: "line" | "fix", rep: number): Promise<{ here: Record<string, unknown>; away: Awaited<ReturnType<typeof craftAway>> }> {
  setArm(arm);
  await atThePlace();
  await kit({ table: name === "run" });
  const code = name === "run" ? RUN_PROGRAM : 'await mc.craft("stick",40);\nreturn mc.inventory();';
  const out = await arena.body.runProgram(code, { timeoutMs: 90000 });
  const c = carried();
  const here = {
    status: out.status,
    error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 300) : null,
    crafting_table: c.crafting_table ?? 0,
    birch_planks: c.birch_planks ?? 0,
    stick: c.stick ?? 0,
    stone_pickaxe: c.stone_pickaxe ?? 0,
    standing: standing(),
    station: out.events.flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : [])),
    placed: out.events.flatMap((e) => (e.type === "placed" ? [`${e.block} ${e.position.x},${e.position.y},${e.position.z}`] : [])),
    seconds: Math.round(out.durationMs / 100) / 10
  };
  const away = await craftAway();
  measure(name, arm, rep, { ...here, away });
  return { here, away };
}

test("run: z19a-s1's program at 320.6 min (a table carried): the line leaves no table and no planks; the fix takes the placed table back", { skip: !want("run"), timeout: REPS * ARMS.length * 120000 + 60000 }, async (t) => {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      const { here, away } = await craftCase("run", arm, rep);
      t.diagnostic(`${arm} ${rep} ${JSON.stringify({ here, away })}`);
      assert.equal(here.status, "ok", String(here.error));
      assert.equal(here.birch_planks, 0, "a table carried: the sticks take every plank, line and fix (the owner's word)");
      assert.equal(here.stone_pickaxe, 1);
      if (arm === "line") {
        assert.equal(here.crafting_table, 0, "the line: the placed table left");
        assert.equal(here.standing, 1);
        assert.notEqual(away.status, "ok", "the line: no pickaxe away from the place");
      } else {
        assert.equal(here.crafting_table, 1, "the fix: the placed table carried again");
        assert.equal(here.standing, 0);
        assert.deepEqual(here.placed, [], "memory hears of no table left");
        assert.equal(away.status, "ok", String(away.error));
        assert.equal(away.carried.stone_pickaxe, 2);
        assert.equal(away.carried.crafting_table, 1);
      }
    }
  }
});

test("none: no table carried, mc.craft(\"stick\", 40): the line uses every plank; the fix keeps 4, enough for the table the pickaxe needs", { skip: !want("none"), timeout: REPS * ARMS.length * 120000 + 60000 }, async (t) => {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      const { here, away } = await craftCase("none", arm, rep);
      t.diagnostic(`${arm} ${rep} ${JSON.stringify({ here, away })}`);
      if (arm === "line") {
        assert.equal(here.status, "ok", String(here.error));
        assert.equal(here.birch_planks, 0);
        assert.equal(here.stick, 45);
        assert.notEqual(away.status, "ok", "the line: no pickaxe away from the place");
      } else {
        assert.equal(here.status, "error");
        assert.match(String(here.error), /^missing_ingredients: crafted 32 of 40 stick, then stopped: no crafting table is carried, so the last 4 planks' worth of wood is kept to make one/);
        assert.equal(here.birch_planks, 4);
        assert.equal(here.stick, 37);
        assert.equal(away.status, "ok", String(away.error));
        assert.equal(away.carried.stone_pickaxe, 1);
        assert.equal(away.carried.crafting_table, 1, "the table made of the 4 planks, carried after");
      }
    }
  }
});

test("kit: no table carried, the quiet moment between programs makes the kit's table of 4 planks (the fix); the line makes none", { skip: !want("kit"), timeout: REPS * ARMS.length * 60000 + 60000 }, async (t) => {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      setArm(arm);
      await atThePlace();
      await kit({ table: false, pickaxes: 2 });
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const until = Date.now() + 20000;
      while (Date.now() < until && (carried().crafting_table ?? 0) === 0) await sleep(100);
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      const c = carried();
      const data = { crafting_table: c.crafting_table ?? 0, birch_planks: c.birch_planks ?? 0, standing: standing(), lines };
      measure("kit", arm, rep, data);
      t.diagnostic(`${arm} ${rep} ${JSON.stringify(data)}`);
      if (arm === "line") {
        assert.equal(data.crafting_table, 0, "the line: no table made");
        assert.equal(data.birch_planks, 20);
      } else {
        assert.equal(data.crafting_table, 1, lines.join("\n"));
        assert.equal(data.birch_planks, 16);
        assert.equal(data.standing, 0);
        assert.ok(lines.some((l) => /^early_gear: no crafting table carried, 20 planks: a crafting table made of 4 planks \(the kit's table\)/.test(l)), lines.join("\n"));
      }
    }
  }
});
