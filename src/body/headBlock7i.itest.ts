// Server tests of round 7i: the two drownings of 2026-11-22 (docs/phases/7i.md).
//   - "ice" (z1p-s2, 64.4 min, full nether gear): the bot on the bottom of a pool two deep, the head in the water,
//     the model's program setting a furnace down and crafting a chest; the water's top freezes over the head
//     (a fill of ice, as the game's freeze sets it). On the line: no reflex (the body read the eyes in the ice,
//     the game made the bot crawl with the eyes in the water), drowning hurts until death.
//   - "pit" (z1q-s5, 9.1 min): the place read from server 5's region file after the run (fixtures/sites/
//     7i-z1q-pit.json.gz, laid again where it was: every pool server runs the seed mcagent-eval), set back to how
//     digDown left it at 7.30 min (no crafting table, the stair's cells over the pit dry, the dirt the model dug
//     back); the run's inventory (14 raw meat, a crafting table, 36 cobblestone, logs); the reflexes on and the
//     model's program `goTo(nearestLand())`. On the line the cook reflex set its table on the one dry step out of
//     the pit and the bot stayed in the water.
//   - "craft" (z1q-s5): the same pit, the bot held afloat at its top (as at 7.307), the model's own mc.craft("furnace")
//     (a table to set down), then the goTo: on the line the table goes onto the stair's dry step beside the pit.
//   - "stair" (z1q-s5): digDown's way back up its stair out of the water it opened into (descend.ts
//     outOfOpenedWater), from the pit's bottom, to the dry step the run named, (-3045, 46, -5451).
// HEADBLOCK7I_REPS (default 2) sets the reps, HEADBLOCK7I a comma list of the drills (all by default).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { DROWN_TYPE_ID, IN_WALL_TYPE_ID } from "./airHurts";
import { holdsWater } from "./breathing";
import { outOfOpenedWater } from "./descend";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { overWater } from "./wayOut";

const REPS = Number(process.env.HEADBLOCK7I_REPS ?? 2);
const ONLY = (process.env.HEADBLOCK7I ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("HeadBot7i");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("time set day");
  await cmd("weather clear");
});

after(async () => {
  await cmd("difficulty easy").catch(() => undefined);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await unloadSite(ow, readSite("7i-z1q-pit")).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
const ARMOUR: Array<[string, string]> = [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

async function kit(items: Kit, armour: boolean): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= Math.min(n, 64)), "the kit", 8000);
  if (armour) for (const [slot, item] of ARMOUR) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

interface Watched {
  alive: boolean;
  lowest: number;
  drownHurts: number;
  wallHurts: number;
  lines: string[];
  at: Vec3;
  program: string;
}

/**
 * The reflexes on and the program run (if any) after `idleMs` with none (the model thinking: the gap in which the
 * reflexes between programs start), `ms` long or until a death, `sample` called every 100 ms: what happened.
 */
async function watch(ms: number, program?: string, options: { idleMs?: number; sample?: () => void } = {}): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let drownHurts = 0;
  let wallHurts = 0;
  const onDeath = (): void => {
    died = true;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    if (packet.sourceTypeId === DROWN_TYPE_ID) drownHurts++;
    if (packet.sourceTypeId === IN_WALL_TYPE_ID) wallHurts++;
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let outcome = "no program";
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < (options.idleMs ?? 0) && !died) {
      options.sample?.();
      await sleep(100);
    }
    const run = program
      ? arena.body.runProgram(program, { timeoutMs: ms }).then(
          (r) => {
            outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error)}` : ""}`;
          },
          (e: unknown) => {
            outcome = `threw: ${String(e)}`;
          }
        )
      : Promise.resolve();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      options.sample?.();
      await sleep(100);
    }
    arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  // old4b: the reaction lines whole (cut at 260 before; craft10's rep 3 lost whose table went onto the dry step).
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, drownHurts, wallHurts, lines, at: bot.entity.position.clone(), program: outcome };
}

function report(t: TestContext, rep: number, o: Watched, extra = ""): void {
  const p = o.at;
  t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, ${o.drownHurts} drowning hurts, ${o.wallHurts} in-wall, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})${extra}; program ${o.program}; ${o.lines.join(" | ") || "no reflex"}`);
}

/** The model's program of z1p-s2's turn 95 (64.0 min). */
const FURNACE_CHEST = `await mc.placeNearby("furnace");
await mc.craft("chest",1);
const chest=await mc.placeNearby("chest");
return {pos: chest.placed.position, inventory: mc.inventory()};`;

describe("7i: the head under a block, the way out of the water", () => {
  test("ice (z1p-s2, 64.4 min): the pool's top freezes over the head of a bot on its bottom, the model's furnace and chest program running", { skip: !want("ice") }, async (t) => {
    const bot = arena.bot;
    const at = arena.at;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await arena.reset();
      // A pool two deep (y 0 and 1) in a stone basin 7 by 7, the air over it.
      await ow(`fill ${at(-3, -1, -3).x} ${at(-3, -1, -3).y} ${at(-3, -1, -3).z} ${at(3, 1, 3).x} ${at(3, 1, 3).y} ${at(3, 1, 3).z} minecraft:stone`);
      await ow(`fill ${at(-2, 0, -2).x} ${at(-2, 0, -2).y} ${at(-2, 0, -2).z} ${at(2, 1, 2).x} ${at(2, 1, 2).y} ${at(2, 1, 2).z} minecraft:water`);
      await kit([["iron_pickaxe", 1], ["stone_sword", 1], ["furnace", 1], ["spruce_planks", 15], ["cobblestone", 61], ["crafting_table", 1], ["cooked_beef", 4]], true);
      const floor = at(0, 0, 0);
      // Held on the bottom (a tp a second, the reflexes off) until the air is about what it was at the freeze.
      const t0 = Date.now();
      while ((bot.oxygenLevel ?? 20) > 10) {
        if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
        await ow(`tp {bot} ${floor.x + 0.7} ${floor.y} ${floor.z + 0.5}`);
        await sleep(400);
      }
      // The freeze: the pool's top to ice but the cell east of the head's (open water to the air, as in the run).
      await ow(`fill ${at(-2, 1, -2).x} ${at(-2, 1, -2).y} ${at(-2, 1, -2).z} ${at(2, 1, 2).x} ${at(2, 1, 2).y} ${at(2, 1, 2).z} minecraft:ice replace minecraft:water`);
      await ow(`setblock ${at(1, 1, 0).x} ${at(1, 1, 0).y} ${at(1, 1, 0).z} minecraft:water`);
      await eventually(() => arena.bot.blockAt(new Vec3(floor.x, floor.y + 1, floor.z))?.name === "ice", "the ice over the head", 4000);
      const o = await watch(25000, FURNACE_CHEST);
      const head = arena.bot.blockAt(new Vec3(floor.x, floor.y + 1, floor.z))?.name;
      report(t, rep, o, `, the head's cell ${head}`);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  /** z1q-s5's place as digDown left it (7.30 min): the region read after the death, set back. */
  const PIT_BEFORE: Array<[number, number, number, string]> = [
    [-3045, 47, -5454, "air"], // the cook reflex's crafting table (7.31 min)
    [-3044, 47, -5454, "air"], // the stair's cells over the pit, flooded at 8.67 by the model's dig
    [-3044, 48, -5454, "air"],
    [-3043, 48, -5454, "dirt"], // the model's digs (8.31, 8.58)
    [-3044, 48, -5455, "dirt"]
  ];
  const PIT_KIT: Kit = [
    ["birch_log", 4], ["stick", 3], ["crafting_table", 1], ["birch_planks", 9], ["chicken", 3], ["sweet_berries", 25], ["black_wool", 1], ["oak_log", 7], ["granite", 6], ["dirt", 1],
    ["cobblestone", 36], ["stone_pickaxe", 1], ["andesite", 2], ["oak_sapling", 1], ["wooden_pickaxe", 1], ["stone_sword", 1], ["white_wool", 6], ["mutton", 11], ["feather", 1]
  ];
  const PIT_AT = { x: -3043.3, y: 45.5, z: -5453.3 };

  async function layPit(): Promise<void> {
    const bot = arena.bot;
    const site = readSite("7i-z1q-pit");
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${PIT_AT.x} ${site.kept.y1 + 60} ${PIT_AT.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - PIT_AT.x, bot.entity.position.z - PIT_AT.z) < 1 && !!bot.blockAt(new Vec3(PIT_AT.x + 8, 45, PIT_AT.z + 8)), "the bot over the place, its chunks in", 30000);
    await sleep(1500);
    await laySite(ow, site);
    for (const [x, y, z, state] of PIT_BEFORE) await ow(`setblock ${x} ${y} ${z} minecraft:${state}`);
    // old4b (docs/phases/old4b.md): the drill starts once the bot's client has the pit's cells as the server has them (the
    // server's own word, `execute if block`). The site's table cell (-3045, 47, -5454), set to air here, still read
    // crafting_table on the client at the craft's start in 3 of 20 reps (the round's craft20k; the server: no table), and those
    // three were the drill's reds: the bot's mc.craft took the table it saw for one standing there and clicked it, the craft ran
    // into its 15 s, and in two of them the server set the table the bot held into that cell at the click (0.26 and 0.31 s: a
    // click on a cell of air or water places the held block there), from the water by the test's reading. The 17 reps whose
    // client had caught up crafted.
    const serverHas = async (c: Vec3, name: string): Promise<boolean> => /passed/i.test(await ow(`execute if block ${c.x} ${c.y} ${c.z} minecraft:${name}`).catch(() => ""));
    for (const [x, y, z, state] of PIT_BEFORE) {
      const cell = new Vec3(x, y, z);
      let agreed = false;
      for (let n = 0; n < 3 && !agreed; n++) {
        const deadline = Date.now() + 2000;
        while (!agreed && Date.now() < deadline) {
          const seen = bot.blockAt(cell)?.name;
          agreed = !!seen && (await serverHas(cell, seen));
          if (!agreed) await sleep(100);
        }
        if (agreed) break;
        // Set through another block, so that the server sends the cell anew.
        await ow(`setblock ${x} ${y} ${z} minecraft:bedrock`);
        await ow(`setblock ${x} ${y} ${z} minecraft:${state}`);
      }
      assert.ok(agreed, `the client's (${x}, ${y}, ${z}) as the server's: the client ${bot.blockAt(cell)?.name}`);
    }
    await cmd("time set day");
    // The dry cave beside the pit is dark: its mobs (a spider, skeletons, zombies on the line's first try) are not
    // this drill's; peaceful for it (the drowning hurts as on easy), easy again after.
    await cmd("difficulty peaceful");
    for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "cod", "salmon", "axolotl"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..48]`).catch(() => undefined);
  }

  const dryNow = (): boolean => {
    const bot = arena.bot;
    const p = bot.entity.position;
    return !holdsWater(bot.blockAt(p.floored())) && !holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored())) && bot.entity.onGround;
  };
  const stationsNear = (): string[] => {
    const out: string[] = [];
    for (let x = -3048; x <= -3040; x++) for (let y = 44; y <= 50; y++) for (let z = -5458; z <= -5449; z++) {
      const n = arena.bot.blockAt(new Vec3(x, y, z))?.name ?? "";
      if (/crafting_table|furnace|smoker/.test(n)) out.push(`${n} (${x}, ${y}, ${z})`);
    }
    return out;
  };
  /**
   * old4b (docs/phases/old4b.md): each station that goes down in the drill's box, at the moment the client gets the block:
   * where the bot stood, the body's own reading of the water round its box (wayOut.ts overWater, the rule of 7i's
   * stationRefusal), the test's reading (the middle's feet, eyes and the cell under), the reaction under way and whether a
   * program ran. For the rep's report: craft10's rep 3 had a table on the dry step and no word of whose it was.
   */
  const stationLog = (t0: number): { stop: () => void; lines: string[] } => {
    const bot = arena.bot;
    const lines: string[] = [];
    const STATION = /crafting_table|furnace|smoker/;
    const onUpdate = (old: Block | null, neu: Block | null): void => {
      if (!neu || !STATION.test(neu.name) || STATION.test(old?.name ?? "")) return;
      const c = neu.position;
      if (c.x < -3048 || c.x > -3040 || c.y < 44 || c.y > 50 || c.z < -5458 || c.z > -5449) return;
      const p = bot.entity.position;
      const wet = ([[0, "feet"], [1.62, "eyes"], [-1, "under"]] as const).filter(([dy]) => holdsWater(bot.blockAt(p.offset(0, dy, 0).floored()))).map(([, w]) => w);
      const body = overWater((q) => bot.blockAt(q), p) ? "water round its box" : "no water round its box";
      lines.push(`${neu.name} (${c.x}, ${c.y}, ${c.z}) at ${((Date.now() - t0) / 1000).toFixed(2)} s: the bot at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})${bot.entity.onGround ? " on the ground" : ""}, ${body}, the test's wet ${wet.join("+") || "none"}, reaction ${arena.body.reflexes.reacting ?? "none"}, program ${arena.body.busy ? "running" : "none"}`);
    };
    bot.on("blockUpdate", onUpdate);
    return { stop: () => bot.removeListener("blockUpdate", onUpdate), lines };
  };

  test("pit (z1q-s5, 7.3 min): in the pit its stair opened into, raw meat and a table carried, the model's goTo to the nearest land", { skip: !want("pit") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Array<{ o: Watched; dry: boolean; stations: string[]; fromWater: string[] }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPit();
      await kit(PIT_KIT, false);
      await ow(`tp {bot} ${PIT_AT.x} ${PIT_AT.y} ${PIT_AT.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(PIT_AT.x, PIT_AT.y, PIT_AT.z)) < 1.5, "the bot in the pit", 10000);
      await cmd("effect clear {bot} minecraft:slow_falling");
      // A station that comes while the bot is in the water (as the run's table at 7.31, the reflexes between digDown
      // and the model's next program, 3 s here): set down from the water.
      const fromWater: string[] = [];
      let seen = stationsNear();
      const sample = (): void => {
        const now = stationsNear();
        const p = bot.entity.position;
        const wet = holdsWater(bot.blockAt(p.floored())) || holdsWater(bot.blockAt(p.offset(0, 1.62, 0).floored()));
        for (const s of now) if (!seen.includes(s) && wet) fromWater.push(s);
        seen = now;
      };
      const o = await watch(45000, `const land=mc.nearestLand({maxDistance:32}); log("land", land);
await mc.goTo(land.position,{range:0,timeoutMs:35000});
return {position:mc.observe().position};`, { idleMs: 3000, sample });
      const dry = dryNow();
      const stations = stationsNear();
      report(t, rep, o, `, ${dry ? "out of the water" : "STILL IN THE WATER"}, stations ${stations.join(", ") || "none"}, set down from the water ${fromWater.join(", ") || "none"}`);
      outcomes.push({ o, dry, stations, fromWater });
    }
    await cmd("difficulty easy");
    for (const { o, dry, fromWater } of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.deepEqual(fromWater, [], "no station set down from the water");
      assert.ok(dry, `out of the water: ${o.program}; ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  test("craft (z1q-s5, 7.31 min): afloat at the pit's top, held there, the model's own craft of a furnace (a table to set down), then its goTo to the nearest land", { skip: !want("craft") }, async (t) => {
    // The run's table was the cook reflex's, set down in the gap between digDown and the model's next program with
    // the bot afloat at the pit's top ("y 46" at 7.307), its eyes in the cell of air over the pit. mc.craft's own
    // table goes the same way (crafting.ts setDownStation, cook.ts placeStation's twin), and with the bot held there
    // (a tp every 150 ms, as 6w's drills hold a bot until its air is down) the moment is the run's every time. Rep 1
    // at feet 46.5 (the feet's cell water), rep 2 at 47.1 (bobbed up into the air over the water, the water under
    // the feet: the first fix let a table go down from there, and the bot stayed in the pit).
    const bot = arena.bot;
    const outcomes: Array<{ o: Watched; dry: boolean; fromWater: string[]; craft: string }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      const holdY = rep % 2 === 0 ? 46.5 : 47.1;
      await fresh();
      await layPit();
      await kit(PIT_KIT.filter(([item]) => item !== "mutton" && item !== "chicken"), false);
      const held = { x: -3043.5, y: holdY, z: -5453.5 };
      await ow(`tp {bot} ${held.x} ${held.y} ${held.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(held.x, held.y, held.z)) < 0.6, "the bot afloat at the pit's top", 10000);
      await cmd("effect clear {bot} minecraft:slow_falling");
      const placed = stationLog(Date.now());
      // In or over the water: the feet's or the eyes' cell, or the one under the feet (the line copy has no wayOut.ts).
      const fromWater: string[] = [];
      let seen = stationsNear();
      const sample = (): void => {
        const now = stationsNear();
        const p = bot.entity.position;
        const wet = [0, 1.62, -1].some((dy) => holdsWater(bot.blockAt(p.offset(0, dy, 0).floored())));
        for (const s of now) if (!seen.includes(s) && wet) fromWater.push(s);
        seen = now;
      };
      arena.body.reflexes.start();
      let holding = true;
      const hold = (async (): Promise<void> => {
        while (holding) {
          await ow(`tp {bot} ${held.x} ${held.y} ${held.z}`).catch(() => undefined);
          sample();
          await sleep(150);
        }
      })();
      let craft = "";
      try {
        const r = await arena.body.runProgram(`try { await mc.craft("furnace", 1); log("crafted"); } catch (e) { log("craft", String(e && e.message || e)); }`, { timeoutMs: 15000 });
        craft = `${r.status}; ${r.logs.join(" | ")}`;
      } finally {
        holding = false;
        await hold;
      }
      const o = await watch(35000, `const land=mc.nearestLand({maxDistance:32}); log("land", land);
await mc.goTo(land.position,{range:0,timeoutMs:30000});
return {position:mc.observe().position};`, { sample });
      placed.stop();
      const dry = dryNow();
      report(t, rep, o, `, held at y ${holdY}: the craft ${craft}; ${dry ? "out of the water" : "STILL IN THE WATER"}, set down from the water ${fromWater.join(", ") || "none"}; stations placed: ${placed.lines.join("; ") || "none"}`);
      outcomes.push({ o, dry, fromWater, craft });
    }
    await cmd("difficulty easy");
    for (const { o, dry, fromWater, craft } of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.deepEqual(fromWater, [], `no station set down from the water (the craft: ${craft})`);
      assert.ok(dry, `out of the water: ${o.program}; ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  test("stair (z1q-s5, 7.3 min): digDown's way back up its stair out of the pit, to the dry step (-3045, 46, -5451)", { skip: !want("stair") }, async (t) => {
    const bot = arena.bot;
    const results: Array<{ text: string | null; dry: boolean }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layPit();
      await kit(PIT_KIT, false);
      await ow(`tp {bot} ${PIT_AT.x} ${PIT_AT.y} ${PIT_AT.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(PIT_AT.x, PIT_AT.y, PIT_AT.z)) < 1.5, "the bot in the pit", 10000);
      await cmd("effect clear {bot} minecraft:slow_falling");
      await sleep(1000);
      const ctx = arena.body.context(AbortSignal.timeout(30000));
      const stair = [new Vec3(-3045, 46, -5451), new Vec3(-3044, 45, -5454)];
      const text = await outOfOpenedWater(ctx, stair).catch((e: unknown) => `threw: ${String(e)}`);
      bot.clearControlStates();
      const dry = dryNow();
      const p = bot.entity.position;
      t.diagnostic(`rep ${rep + 1}: ${text}; ${dry ? "out of the water" : "STILL IN THE WATER"} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`);
      results.push({ text, dry });
    }
    await cmd("difficulty easy");
    for (const r of results) assert.ok(r.dry, `out of the water: ${r.text}`);
  });
});
